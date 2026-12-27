import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PostgresBallRepository } from '../src/infrastructure/db/ball-repository.js';
import { PostgresCommentaryRepository } from '../src/infrastructure/db/commentary-repository.js';
import { PostgresSimulatorLease } from '../src/infrastructure/db/lease-repository.js';
import { PostgresMatchRepository } from '../src/infrastructure/db/match-repository.js';
import { migrate } from '../src/infrastructure/db/migrate.js';
import { newBall } from './balls.js';
import { createTestDatabase, type TestDatabase } from './database.js';

let db: TestDatabase;
let balls: PostgresBallRepository;
let matches: PostgresMatchRepository;
let lease: PostgresSimulatorLease;

beforeAll(async () => {
  db = await createTestDatabase();
  await migrate(db.pool);
  balls = new PostgresBallRepository(db.pool);
  matches = new PostgresMatchRepository(db.pool);
  lease = new PostgresSimulatorLease(db.pool);
});
afterAll(() => db.drop());
beforeEach(async () => {
  await db.pool.query(
    `TRUNCATE commentary, balls, innings, simulator_lease CASCADE;
     UPDATE matches SET last_seq = 0, current_run = 1;`,
  );
});

describe('saving balls', () => {
  it('numbers balls 1, 2, 3 and keeps the innings total in step', async () => {
    await balls.append(newBall(), 0);
    await balls.append(newBall({ ball: 2, scoreRuns: 8, scoreLegalBalls: 2 }), 1);
    const third = await balls.append(
      newBall({ ball: 3, scoreRuns: 9, scoreWickets: 1, scoreLegalBalls: 3 }),
      2,
    );

    expect(third?.seq).toBe(3);
    expect(await matches.find('demo')).toEqual({
      id: 'demo',
      title: 'Krikbuzz Premier Demo T20',
      lastSeq: 3,
      currentRun: 1,
      innings: [
        {
          innings: 1,
          battingTeam: 'a',
          bowlingTeam: 'b',
          target: null,
          runs: 9,
          wickets: 1,
          legalBalls: 3,
          end: null,
        },
      ],
    });
  });

  it('reads back exactly what was saved', async () => {
    const extra = { kind: 'no_ball', runs: 1 } as const;
    const wicket = { kind: 'run_out', end: 'non_striker', fielder: 'B7' } as const;
    const { battingTeam, bowlingTeam, end, ...expected } = newBall({
      innings: 2,
      target: 150,
      extra,
      wicket,
    });
    const saved = await balls.append({ ...expected, battingTeam, bowlingTeam, end }, 0);

    expect(await balls.listSince('demo', 0)).toEqual([{ ...expected, ...saved, liveLine: null }]);
  });

  it('saves nothing at all when the expected number is out of date', async () => {
    await balls.append(newBall(), 0);

    expect(await balls.append(newBall({ run: 2, scoreRuns: 99 }), 0)).toBeNull();
    expect(await matches.find('demo')).toMatchObject({ lastSeq: 1, currentRun: 1 });
    expect(await balls.listSince('demo', 0)).toHaveLength(1);
  });

  it('lets exactly one of many simultaneous writers win', async () => {
    const results = await Promise.all(Array.from({ length: 20 }, () => balls.append(newBall(), 0)));

    expect(results.filter((result) => result !== null)).toHaveLength(1);
    expect(await balls.listSince('demo', 0)).toHaveLength(1);
  });

  it('uses no sequence number when the ball breaks a database rule', async () => {
    await expect(balls.append(newBall({ over: 21 }), 0)).rejects.toThrow(/check constraint/);
    expect(await matches.find('demo')).toMatchObject({ lastSeq: 0, innings: [] });
  });
});

describe('reading and cleaning up balls', () => {
  beforeEach(async () => {
    for (let seq = 0; seq < 6; seq += 1) {
      await balls.append(newBall({ run: Math.floor(seq / 2) + 1 }), seq);
    }
  });

  it('returns only balls after `since`, in order', async () => {
    const found = await balls.listSince('demo', 3);

    expect(found.map(({ seq }) => seq)).toEqual([4, 5, 6]);
    expect(await balls.listSince('demo', 6)).toEqual([]);
    expect((await balls.listRun('demo', 2)).map(({ seq }) => seq)).toEqual([3, 4]);
  });

  it('keeps the newest runs and never reuses a number', async () => {
    expect(await balls.deleteOldRuns(2)).toBe(2);
    expect((await balls.listSince('demo', 0)).map(({ seq }) => seq)).toEqual([3, 4, 5, 6]);
    expect((await balls.append(newBall({ run: 3 }), 6))?.seq).toBe(7);
  });
});

describe('live commentary', () => {
  it('keeps one line per ball, returns it with the ball, and goes when the ball goes', async () => {
    const commentary = new PostgresCommentaryRepository(db.pool);
    await balls.append(newBall(), 0);
    await balls.append(newBall({ run: 9 }), 1);
    const line = { matchId: 'demo', seq: 1, text: 'What a hit from A1!', model: 'm' };

    expect(await commentary.save(line)).toBe(true);
    expect(await commentary.save({ ...line, text: 'Too late.' })).toBe(false);
    expect((await balls.listSince('demo', 0)).map((ball) => ball.liveLine)).toEqual([
      'What a hit from A1!',
      null,
    ]);

    expect(await balls.deleteOldRuns(2)).toBe(1);
    const { rows } = await db.pool.query('SELECT seq FROM commentary');
    expect(rows).toEqual([]);
  });
});

describe('simulator lease', () => {
  it('has one holder at a time, who can renew and release it', async () => {
    expect(await lease.acquire('demo', 'one', 10_000)).toBe(true);
    expect(await lease.acquire('demo', 'two', 10_000)).toBe(false);
    expect(await lease.acquire('demo', 'one', 10_000)).toBe(true);

    await lease.release('demo', 'two');
    expect(await lease.acquire('demo', 'two', 10_000)).toBe(false);

    await lease.release('demo', 'one');
    expect(await lease.acquire('demo', 'two', 10_000)).toBe(true);
  });

  it('can be taken over once it expires', async () => {
    await lease.acquire('demo', 'crashed', 1);
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(await lease.acquire('demo', 'new', 10_000)).toBe(true);
  });
});
