import { summariesResponseSchema, type MatchMessage, type Summary } from '@krikbuzz/shared';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiUnavailableError } from '../src/application/ai/ports.js';
import { toBallMessage } from '../src/application/messages.js';
import { Summaries } from '../src/application/summaries.js';
import { PostgresBallRepository } from '../src/infrastructure/db/ball-repository.js';
import { PostgresMatchRepository } from '../src/infrastructure/db/match-repository.js';
import { migrate } from '../src/infrastructure/db/migrate.js';
import { PostgresSummaryRepository } from '../src/infrastructure/db/summary-repository.js';
import { createLogger } from '../src/infrastructure/logger.js';
import { createApp } from '../src/interfaces/http/app.js';
import { summariesRouter } from '../src/interfaces/http/summaries.js';
import { createTestDatabase, type TestDatabase } from './database.js';
import { eventually } from './eventually.js';
import { playScript, SCRIPT } from './scripted-match.js';

const PLAIN =
  'Coastal Comets were all out for 33 in 3.5 overs. Desert Falcons need 34 runs in 20 overs to win.';
const written = {
  opening: 'Talonji turned a bright start into a collapse in no time.',
  highlights: [
    { id: 'best_bowler', headline: 'Talonji tears through the batting' },
    { id: 'best_over', headline: 'A costly start with the ball' },
    { id: 'top_scorer', headline: 'Saltwala holds firm' },
  ],
};

let db: TestDatabase;
let balls: PostgresBallRepository;
let summaries: Summaries;
let published: Summary[];
let watching: number;
const ai = { ask: vi.fn() };
const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
const script = playScript();
const FIRST_INNINGS = script.filter(({ innings }) => innings === 1).length;

const create = () =>
  new Summaries(
    ai,
    new PostgresMatchRepository(db.pool),
    balls,
    new PostgresSummaryRepository(db.pool),
    {
      publish: (message: MatchMessage) => {
        if (message.type === 'summary') published.push(message);
      },
    },
    () => watching,
    log,
  );
/** Saves balls of the script up to this number, and returns the last one. */
async function bowl(until: number, played = script) {
  const { rows } = await db.pool.query<{ last_seq: number }>('SELECT last_seq FROM matches');
  for (let seq = rows[0]?.last_seq ?? 0; seq < until; seq += 1) {
    const ball = played[seq];
    if (ball) await balls.append(ball, seq);
  }
  const last = played[until - 1];
  if (!last) throw new RangeError('The script is shorter.');
  return toBallMessage({ ...last, seq: until, at: new Date(), liveLine: null });
}
const aiWrites = (value: object) => ai.ask.mockResolvedValue({ value, model: 'm' });

beforeAll(async () => {
  db = await createTestDatabase();
  await migrate(db.pool);
  balls = new PostgresBallRepository(db.pool);
});
afterAll(() => db.drop());
beforeEach(async () => {
  vi.resetAllMocks();
  [published, watching] = [[], 1];
  aiWrites(written);
  await db.pool.query(
    `TRUNCATE innings_summaries, commentary, balls, innings;
     UPDATE matches SET last_seq = 0, current_run = 1;`,
  );
  summaries = create();
});

describe('Summaries', () => {
  it('sends our own summary at once and the AI version after it', async () => {
    summaries.onBall(await bowl(FIRST_INNINGS));
    await eventually(() => {
      expect(published).toHaveLength(2);
    });
    const [ours, better] = published;

    expect(ours).toMatchObject({
      run: 1,
      innings: 1,
      battingTeam: { name: 'Coastal Comets' },
      text: PLAIN,
      byAi: false,
    });
    expect(better).toMatchObject({
      text: `${written.opening} ${PLAIN}`,
      byAi: true,
      highlights: [
        {
          title: 'Talonji tears through the batting',
          detail: 'Farhan Talonji had the best figures: 6 wickets for 14 runs in 2 overs.',
        },
        { title: 'A costly start with the ball' },
        { title: 'Saltwala holds firm' },
      ],
    });
    expect(await summaries.list('demo')).toEqual([better]);
  });

  it('does nothing for a ball in the middle of an innings', async () => {
    summaries.onBall(await bowl(FIRST_INNINGS - 1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(published).toEqual([]);
  });

  it('replaces only the parts that claim too much', async () => {
    aiWrites({
      opening: 'The Comets lost 10 wickets.',
      highlights: [
        { id: 'best_bowler', headline: 'Talonji takes 9 wickets' },
        { id: 'extras', headline: 'Loose balls did not help much' },
        { id: 'extras', headline: 'The same fact again, sadly' },
      ],
    });
    summaries.onBall(await bowl(FIRST_INNINGS));
    await eventually(() => {
      expect(published).toHaveLength(2);
    });
    expect(published[1]?.text).toBe(PLAIN);
    expect(published[1]?.highlights.map(({ title }) => title)).toEqual([
      'Farhan Talonji is the pick of the bowlers',
      'Loose balls did not help much',
      'Kiran Saltwala leads the scoring',
    ]);
  });

  it('keeps our own summary when no AI is available, and does not ask again and again', async () => {
    ai.ask.mockRejectedValue(new AiUnavailableError('none'));
    summaries.onBall(await bowl(FIRST_INNINGS));
    await eventually(() => {
      expect(ai.ask).toHaveBeenCalledOnce();
    });
    for (let visit = 0; visit < 3; visit += 1) {
      expect(await summaries.list('demo')).toMatchObject([{ text: PLAIN, byAi: false }]);
    }
    expect(ai.ask).toHaveBeenCalledOnce();
    expect(log.error).not.toHaveBeenCalled();
  });

  it('saves the AI call until somebody is there to read it', async () => {
    watching = 0;
    summaries.onBall(await bowl(FIRST_INNINGS));
    await eventually(() => {
      expect(published).toHaveLength(1);
    });
    expect(ai.ask).not.toHaveBeenCalled();

    expect(await summaries.list('demo')).toMatchObject([{ byAi: false }]);
    await eventually(() => {
      expect(published[1]).toMatchObject({ byAi: true });
    });
  });

  it('adds a summary that a stopped server left out', async () => {
    await bowl(FIRST_INNINGS + 3);
    expect(await summaries.list('demo')).toMatchObject([{ innings: 1, text: PLAIN }]);
  });

  it('writes one summary when two servers see the same missing one', async () => {
    await bowl(FIRST_INNINGS + 1);
    const lists = await Promise.all([summaries.list('demo'), create().list('demo')]);
    for (const list of lists) expect(list).toHaveLength(1);
    expect(published.filter(({ byAi }) => !byAi)).toHaveLength(1);
  });

  it('tells the result after the second innings, newest first', async () => {
    const whole = playScript([SCRIPT[0], [['Neel Harbourne', '6 6 6 6 6 6']]]);
    await bowl(whole.length, whole);
    const [second, first] = await summaries.list('demo');
    expect(second).toMatchObject({
      innings: 2,
      battingTeam: { name: 'Desert Falcons' },
      text: 'Desert Falcons made 36/0 in 1 over. Desert Falcons won by 10 wickets.',
    });
    expect(first).toMatchObject({ innings: 1 });
  });

  it('is served by GET /api/matches/:id/summaries', async () => {
    await bowl(FIRST_INNINGS);
    const app = createApp({
      logger: createLogger('silent'),
      apiRouters: [summariesRouter(summaries)],
    });
    const response = await request(app).get('/api/matches/demo/summaries').expect(200);
    expect(summariesResponseSchema.parse(response.body).summaries).toHaveLength(1);
    await request(app).get('/api/matches/nothing/summaries').expect(404);
  });
});
