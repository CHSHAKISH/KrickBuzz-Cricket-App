import {
  ballsResponseSchema,
  currentRunSchema,
  matchesResponseSchema,
  matchSummarySchema,
  scorecardSchema,
} from '@krikbuzz/shared';
import { matchResult, replayBalls, toInningsScorecard } from '@krikbuzz/shared/cricket';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MatchEngine } from '../src/application/match-engine.js';
import { MatchQueries } from '../src/application/match-queries.js';
import { InMemoryMessageBus } from '../src/infrastructure/bus/in-memory-bus.js';
import { PostgresBallRepository } from '../src/infrastructure/db/ball-repository.js';
import { PostgresMatchRepository } from '../src/infrastructure/db/match-repository.js';
import { migrate } from '../src/infrastructure/db/migrate.js';
import { createLogger } from '../src/infrastructure/logger.js';
import { createApp } from '../src/interfaces/http/app.js';
import { matchesRouter } from '../src/interfaces/http/matches.js';
import { createTestDatabase, type TestDatabase } from './database.js';

let db: TestDatabase;
let app: Express;
let balls: PostgresBallRepository;
let lastSeq = 0;

beforeAll(async () => {
  const logger = createLogger('silent');
  db = await createTestDatabase();
  await migrate(db.pool);
  const matches = new PostgresMatchRepository(db.pool);
  balls = new PostgresBallRepository(db.pool);
  const engine = new MatchEngine('demo', {
    matches,
    balls,
    random: Math.random,
    publisher: new InMemoryMessageBus(),
    log: logger,
  });
  // Stop part-way through the second innings of the second run.
  for (;;) {
    const ball = await engine.bowl();
    lastSeq = ball.seq;
    if (ball.run === 2 && ball.innings === 2 && ball.over === 2) break;
  }
  app = createApp({ logger, apiRouters: [matchesRouter(new MatchQueries(matches, balls))] });
}, 30_000);
afterAll(() => db.drop());

describe('match endpoints', () => {
  it('lists matches with a live score', async () => {
    const response = await request(app).get('/api/matches').expect(200);
    const { matches } = matchesResponseSchema.parse(response.body);

    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({ id: 'demo', status: 'live', run: 2, lastSeq });
    expect(matches[0]?.innings).toHaveLength(2);
  });

  it('returns one match', async () => {
    const response = await request(app).get('/api/matches/demo').expect(200);

    expect(matchSummarySchema.parse(response.body).id).toBe('demo');
  });

  it('returns every ball after `since`, in order', async () => {
    const all = ballsResponseSchema.parse(
      (await request(app).get('/api/matches/demo/balls?since=0').expect(200)).body,
    );
    const recent = ballsResponseSchema.parse(
      (
        await request(app)
          .get(`/api/matches/demo/balls?since=${lastSeq - 5}`)
          .expect(200)
      ).body,
    );

    expect(all.gap).toBe(false);
    expect(all.balls.map(({ seq }) => seq)).toEqual(
      Array.from({ length: lastSeq }, (_, i) => i + 1),
    );
    expect(recent.balls).toEqual(all.balls.slice(-5));
  });

  it('treats a missing `since` as 0, and returns nothing when up to date', async () => {
    const all = await request(app).get('/api/matches/demo/balls').expect(200);
    const none = await request(app).get(`/api/matches/demo/balls?since=${lastSeq}`).expect(200);

    expect(ballsResponseSchema.parse(all.body).balls).toHaveLength(lastSeq);
    expect(none.body).toEqual({ balls: [], gap: false });
  });

  it('gives a scorecard that adds up', async () => {
    const response = await request(app).get('/api/matches/demo/scorecard').expect(200);
    const card = scorecardSchema.parse(response.body);

    expect(card).toMatchObject({ run: 2, lastSeq, result: null });
    expect(card.innings.map(({ complete }) => complete)).toEqual([true, false]);
    for (const { score, batters, bowlers, extras, fallOfWickets } of card.innings) {
      const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
      expect(sum(batters.map(({ runs }) => runs)) + extras.total).toBe(score.runs);
      expect(sum(bowlers.map(({ runs }) => runs)) + extras.byes + extras.legByes).toBe(score.runs);
      expect(fallOfWickets).toHaveLength(score.wickets);
      expect(batters.filter(({ dismissal }) => dismissal)).toHaveLength(score.wickets);
    }
  });

  it('gives an app all it needs to build the very same scorecard itself', async () => {
    const response = await request(app).get('/api/matches/demo/current').expect(200);
    const current = currentRunSchema.parse(response.body);
    const saved = await request(app).get('/api/matches/demo/scorecard').expect(200);

    const innings = replayBalls(current.teams, current.balls);
    const teamOf = (id: string) => {
      const team = current.teams.find((candidate) => candidate.id === id);
      if (!team) throw new Error(`Unknown team ${id}`);
      return { id, name: team.name, shortName: team.shortName };
    };
    expect({
      matchId: current.matchId,
      run: current.run,
      lastSeq: current.lastSeq,
      innings: innings.map((state) => toInningsScorecard(state, teamOf)),
      result: matchResult(innings[0], innings[1], (id) => teamOf(id).name),
    }).toEqual(saved.body);
  });

  it.each([
    ['/api/matches/nope/current', 404, 'MATCH_NOT_FOUND'],
    ['/api/matches/nope', 404, 'MATCH_NOT_FOUND'],
    ['/api/matches/nope/balls', 404, 'MATCH_NOT_FOUND'],
    ['/api/matches/nope/scorecard', 404, 'MATCH_NOT_FOUND'],
    ['/api/matches/demo/balls?since=-1', 400, 'INVALID_INPUT'],
    ['/api/matches/demo/balls?since=abc', 400, 'INVALID_INPUT'],
    ['/api/matches/demo/balls?since=99999999999', 400, 'INVALID_INPUT'],
    [`/api/matches/${encodeURIComponent("x' OR 1=1--")}/balls`, 400, 'INVALID_INPUT'],
  ])('rejects %s', async (path, status, code) => {
    const response = await request(app).get(path).expect(status);

    expect(response.body).toMatchObject({ error: { code } });
  });

  it('compresses long responses', async () => {
    const response = await request(app).get('/api/matches/demo/balls').expect(200);

    expect(response.headers['content-encoding']).toBe('gzip');
  });

  // Last, because it deletes balls.
  it('reports a gap when older balls have been cleaned up', async () => {
    await balls.deleteOldRuns(1);
    const response = await request(app).get('/api/matches/demo/balls?since=3').expect(200);
    const { gap, balls: remaining } = ballsResponseSchema.parse(response.body);

    expect(gap).toBe(true);
    expect(remaining.at(-1)?.seq).toBe(lastSeq);
    expect(remaining.every(({ run }) => run === 2)).toBe(true);
  });
});
