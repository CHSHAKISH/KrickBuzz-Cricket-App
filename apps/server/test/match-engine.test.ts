import { ballSchema, type Ball } from '@krikbuzz/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MatchEngine } from '../src/application/match-engine.js';
import { InMemoryMessageBus } from '../src/infrastructure/bus/in-memory-bus.js';
import { PostgresBallRepository } from '../src/infrastructure/db/ball-repository.js';
import { PostgresMatchRepository } from '../src/infrastructure/db/match-repository.js';
import { migrate } from '../src/infrastructure/db/migrate.js';
import { createLogger } from '../src/infrastructure/logger.js';
import { createTestDatabase, type TestDatabase } from './database.js';

let db: TestDatabase;
beforeAll(async () => {
  db = await createTestDatabase();
  await migrate(db.pool);
});
afterAll(() => db.drop());

const newEngine = () =>
  new MatchEngine('demo', {
    matches: new PostgresMatchRepository(db.pool),
    balls: new PostgresBallRepository(db.pool),
    random: Math.random,
    publisher: new InMemoryMessageBus(),
    log: createLogger('silent'),
  });

describe('MatchEngine', () => {
  // About 500 database round trips, which can be slow on a busy machine.
  it('plays whole matches with no gaps, surviving restarts and a rival writer', async () => {
    const played: Ball[] = [];
    let engine = newEngine();
    const rival = newEngine();
    // Run 3 begins only after two complete matches.
    while (played.at(-1)?.run !== 3) {
      if (played.length % 50 === 25) engine = newEngine();
      played.push(await (played.length % 40 === 39 ? rival : engine).bowl());
    }

    expect(played.map(({ seq }) => seq)).toEqual(played.map((_, i) => i + 1));
    for (const ball of played) ballSchema.parse(ball);

    for (const [run, innings] of [
      [1, 1],
      [1, 2],
      [2, 1],
      [2, 2],
    ]) {
      const balls = played.filter((ball) => ball.run === run && ball.innings === innings);
      const final = balls.at(-1)?.score;
      // Add everything up again here, independently of the scoring engine.
      expect(final?.runs).toBe(balls.reduce((sum, ball) => sum + ball.runs, 0));
      expect(final?.wickets).toBe(balls.filter((ball) => ball.wicket).length);
      expect(final?.legalBalls).toBe(balls.filter((ball) => ball.legal).length);
    }
  }, 30_000);

  it('keeps every ball when two engines bowl at once', async () => {
    const [one, two] = [newEngine(), newEngine()];
    const results = await Promise.all([one.bowl(), two.bowl()]);
    const [low, high] = results.map(({ seq }) => seq).sort((a, b) => a - b);

    expect(high).toBe((low ?? 0) + 1);
  });

  it('reports a match that does not exist', async () => {
    const engine = new MatchEngine('missing', {
      matches: new PostgresMatchRepository(db.pool),
      balls: new PostgresBallRepository(db.pool),
      random: Math.random,
      publisher: new InMemoryMessageBus(),
      log: createLogger('silent'),
    });

    await expect(engine.bowl()).rejects.toMatchObject({ code: 'MATCH_NOT_FOUND' });
  });
});
