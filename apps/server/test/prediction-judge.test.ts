import type { LeaderboardMessage, MatchMessage } from '@krikbuzz/shared';
import { bucketOf, pointsFor, type Bucket } from '@krikbuzz/shared/cricket';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MatchEngine } from '../src/application/match-engine.js';
import type { NewBall } from '../src/application/ports.js';
import { PredictionJudge } from '../src/application/prediction-judge.js';
import { InMemoryMessageBus } from '../src/infrastructure/bus/in-memory-bus.js';
import { PostgresBallRepository } from '../src/infrastructure/db/ball-repository.js';
import { PostgresMatchRepository } from '../src/infrastructure/db/match-repository.js';
import { migrate } from '../src/infrastructure/db/migrate.js';
import { PostgresPredictionRepository } from '../src/infrastructure/db/prediction-repository.js';
import { newBall } from './balls.js';
import { createTestDatabase, type TestDatabase } from './database.js';
import { makeBall } from './live-client.js';

const log = { info: () => undefined, warn: () => undefined, error: () => undefined };

let db: TestDatabase;
let balls: PostgresBallRepository;
let predictions: PostgresPredictionRepository;
let fans: { asha: string; ravi: string; meera: string };
let messages: LeaderboardMessage[];
let judge: PredictionJudge;
let seq = 0;

const makeJudge = () =>
  new PredictionJudge(
    'demo',
    predictions,
    {
      publish: (message: MatchMessage) => {
        if (message.type === 'leaderboard') messages.push(message);
      },
    },
    log,
  );

beforeAll(async () => {
  db = await createTestDatabase();
  await migrate(db.pool);
  balls = new PostgresBallRepository(db.pool);
  predictions = new PostgresPredictionRepository(db.pool);
  const { rows } = await db.pool.query<{ id: string }>(
    `INSERT INTO users (email, name, password_hash)
     VALUES ('asha@example.com', 'Asha', '-'), ('ravi@example.com', 'Ravi', '-'),
            ('meera@example.com', 'Meera', '-') RETURNING id`,
  );
  const [asha = '', ravi = '', meera = ''] = rows.map(({ id }) => id);
  fans = { asha, ravi, meera };
});
afterAll(() => db.drop());
beforeEach(async () => {
  seq = 0;
  messages = [];
  judge = makeJudge();
  await db.pool.query(
    `TRUNCATE predictions, commentary, balls, innings CASCADE;
     UPDATE matches SET last_seq = 0, current_run = 1;`,
  );
});

const guess = async (fan: keyof typeof fans, over: number, bucket: Bucket, innings: 1 | 2 = 1) => {
  const { outcome } = await predictions.place({
    matchId: 'demo',
    userId: fans[fan],
    run: undefined,
    innings,
    over,
    bucket,
  });
  expect(outcome).toBe('placed');
};
async function bowl(change: Partial<NewBall>) {
  await balls.append(newBall(change), seq);
  seq += 1;
}
/** Six legal balls, plus a wide worth `wide` runs before the last one. */
async function bowlOver(over: number, runs: number[], wide = 0) {
  for (const [i, batRuns] of runs.entries()) {
    const scoreLegalBalls = (over - 1) * 6 + i + 1;
    if (i === 5 && wide > 0) {
      const extra = { kind: 'wide', runs: wide } as const;
      await bowl({ over, ball: 6, batRuns: 0, extra, scoreLegalBalls: scoreLegalBalls - 1 });
    }
    await bowl({ over, ball: i + 1, batRuns, scoreLegalBalls });
  }
}
const board = async (run: number | null = null) =>
  (await predictions.top('demo', run, 10)).map(({ rank, name, points }) => [rank, name, points]);

describe('scoring an over', () => {
  it('gives 10, 3 or 0 points, counts extras, and tells the fans', async () => {
    await guess('asha', 1, '11+');
    await guess('ravi', 1, '6-10');
    await guess('meera', 1, '0-5');
    await bowlOver(1, [4, 1, 1, 0, 2, 1], 2);
    await judge.scoreFinished();

    expect(await board()).toEqual([
      [1, 'Asha', 10],
      [2, 'Ravi', 3],
      [3, 'Meera', 0],
    ]);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ over: 1, runs: 11, bucket: '11+' });
    expect(messages[0]?.leaderboard[0]).toMatchObject({ name: 'Asha', points: 10, correct: 1 });
  });

  it('waits until the sixth legal ball', async () => {
    await guess('asha', 1, '0-5');
    await bowl({ over: 1, ball: 5, batRuns: 0, scoreLegalBalls: 5 });
    await bowl({
      over: 1,
      ball: 6,
      batRuns: 0,
      extra: { kind: 'wide', runs: 1 },
      scoreLegalBalls: 5,
    });
    await judge.scoreFinished();
    expect(messages).toEqual([]);

    await bowl({ over: 1, ball: 6, batRuns: 0, scoreLegalBalls: 6 });
    await judge.scoreFinished();
    expect(await board()).toEqual([[1, 'Asha', 10]]);
  });

  it('never gives points twice, even with several servers scoring at once', async () => {
    await guess('asha', 1, '0-5');
    await guess('ravi', 1, '6-10');
    await bowlOver(1, [0, 0, 0, 0, 0, 0]);
    await Promise.all(Array.from({ length: 8 }, () => makeJudge().scoreFinished()));
    await judge.scoreFinished();

    expect(await board()).toEqual([
      [1, 'Asha', 10],
      [2, 'Ravi', 3],
    ]);
    expect(messages).toHaveLength(1);
  });

  it('catches up on overs that were missed', async () => {
    await guess('asha', 1, '0-5');
    await guess('asha', 2, '11+');
    await bowlOver(1, [0, 0, 0, 0, 0, 0]);
    await bowlOver(2, [6, 6, 0, 0, 0, 0]);
    await judge.scoreFinished();

    expect(messages.map(({ over }) => over)).toEqual([1, 2]);
    expect(await board()).toEqual([[1, 'Asha', 20]]);
  });

  it('scores a short last over, and cancels overs that were never bowled', async () => {
    await guess('asha', 1, '0-5');
    await guess('asha', 2, '0-5');
    await guess('ravi', 2, '0-5');
    await guess('ravi', 1, '6-10', 2);
    await bowl({ batRuns: 4, scoreWickets: 10, end: 'all_out' });
    await judge.scoreFinished();

    const mine = await predictions.listOf('demo', fans.asha, 1);
    expect(mine.map(({ over, status, points }) => [over, status, points])).toEqual([
      [2, 'void', null],
      [1, 'scored', 10],
    ]);
    // The second innings has not been played, so that guess stays open.
    expect((await predictions.listOf('demo', fans.ravi, 1)).map((p) => p.status)).toEqual([
      'open',
      'void',
    ]);
  });

  it('shares a rank between equal fans, and can count one run only', async () => {
    await guess('asha', 1, '0-5');
    await guess('ravi', 1, '0-5');
    await bowlOver(1, [0, 0, 0, 0, 0, 0]);
    await judge.scoreFinished();
    await db.pool.query('UPDATE predictions SET run = 5 WHERE user_id = $1', [fans.ravi]);
    await guess('meera', 2, '0-5');

    expect(await board()).toEqual([
      [1, 'Asha', 10],
      [1, 'Ravi', 10],
      [3, 'Meera', 0],
    ]);
    expect(await board(5)).toEqual([[1, 'Ravi', 10]]);
    expect(await predictions.standingOf('demo', fans.meera)).toMatchObject({ rank: 3, points: 0 });
  });
});

describe('PredictionJudge', () => {
  it('survives a database problem and scores the over the next time', async () => {
    await guess('asha', 1, '0-5');
    await bowlOver(1, [0, 0, 0, 0, 0, 0]);
    const failure = vi.spyOn(predictions, 'listUnscored').mockRejectedValueOnce(new Error('down'));
    await judge.scoreFinished();
    expect(messages).toEqual([]);
    failure.mockRestore();

    await judge.scoreFinished();
    expect(messages).toHaveLength(1);
  });

  it('only asks the database when an over ends', () => {
    const list = vi.spyOn(predictions, 'listUnscored').mockResolvedValue([]);
    judge.onBall(makeBall(1));
    expect(list).not.toHaveBeenCalled();
    judge.onBall({ ...makeBall(2), ball: 6 });
    expect(list).toHaveBeenCalledTimes(1);
    list.mockRestore();
  });

  it('agrees with a full match bowled by the real engine', async () => {
    const bus = new InMemoryMessageBus();
    const engine = new MatchEngine('demo', {
      matches: new PostgresMatchRepository(db.pool),
      balls,
      random: Math.random,
      publisher: bus,
      log,
    });
    for (let over = 1; over <= 20; over += 1) {
      await guess('asha', over, '6-10');
      await guess('asha', over, '6-10', 2);
    }
    bus.subscribe((message) => {
      if (message.type === 'ball') judge.onBall(message);
    });
    const totals = new Map<string, number>();
    for (;;) {
      const ball = await engine.bowl();
      if (ball.run === 2) break;
      const key = `${ball.innings}.${ball.over}`;
      totals.set(key, (totals.get(key) ?? 0) + ball.runs);
    }
    await judge.scoreFinished();

    const mine = await predictions.listOf('demo', fans.asha, 1);
    expect(mine).toHaveLength(40);
    for (const { innings, over, status, runs, points } of mine) {
      const total = totals.get(`${innings}.${over}`);
      expect([status, runs, points]).toEqual(
        total === undefined
          ? ['void', null, null]
          : ['scored', total, pointsFor('6-10', bucketOf(total))],
      );
    }
  }, 30_000);
});
