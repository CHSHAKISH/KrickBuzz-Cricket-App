import {
  leaderboardSchema,
  myPredictionsSchema,
  predictionResponseSchema,
  type PredictInput,
} from '@krikbuzz/shared';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AuthService } from '../src/application/auth/auth-service.js';
import type { NewBall } from '../src/application/ports.js';
import { Predictions } from '../src/application/predictions.js';
import { RateLimiter } from '../src/application/rate-limiter.js';
import { Argon2PasswordHasher } from '../src/infrastructure/auth/argon2-hasher.js';
import { JwtTokenService } from '../src/infrastructure/auth/jwt-token-service.js';
import { PostgresBallRepository } from '../src/infrastructure/db/ball-repository.js';
import { PostgresMatchRepository } from '../src/infrastructure/db/match-repository.js';
import { migrate } from '../src/infrastructure/db/migrate.js';
import { PostgresPredictionRepository } from '../src/infrastructure/db/prediction-repository.js';
import { PostgresUserRepository } from '../src/infrastructure/db/user-repository.js';
import { createLogger } from '../src/infrastructure/logger.js';
import { createApp } from '../src/interfaces/http/app.js';
import { predictionsRouter } from '../src/interfaces/http/predictions.js';
import { newBall } from './balls.js';
import { createTestDatabase, type TestDatabase } from './database.js';

let db: TestDatabase;
let app: Express;
let auth: AuthService;
let balls: PostgresBallRepository;
let predictions: Predictions;
let asha: { token: string; id: string };
let ravi: { token: string; id: string };
let seq = 0;

const logger = createLogger('silent');
const appWith = (limit: number) =>
  createApp({
    logger,
    apiRouters: [
      predictionsRouter(auth, predictions, new RateLimiter({ limit, windowMs: 60_000 })),
    ],
  });

async function signup(name: string) {
  const email = `${name.toLowerCase()}@example.com`;
  const { token, user } = await auth.signup({ email, password: 'fan-password', name });
  return { token, id: user.id };
}

beforeAll(async () => {
  db = await createTestDatabase();
  await migrate(db.pool);
  const hasher = new Argon2PasswordHasher({ memory: 64, passes: 1, parallelism: 1 });
  auth = new AuthService(
    new PostgresUserRepository(db.pool),
    hasher,
    new JwtTokenService('s'.repeat(32)),
  );
  balls = new PostgresBallRepository(db.pool);
  predictions = new Predictions(
    new PostgresMatchRepository(db.pool),
    new PostgresPredictionRepository(db.pool),
  );
  asha = await signup('Asha');
  ravi = await signup('Ravi');
  app = appWith(1_000);
});
afterAll(() => db.drop());
beforeEach(async () => {
  seq = 0;
  await db.pool.query(
    `TRUNCATE predictions, commentary, balls, innings CASCADE;
     UPDATE matches SET last_seq = 0, current_run = 1;`,
  );
});

async function bowl(change: Partial<NewBall>) {
  await balls.append(newBall(change), seq);
  seq += 1;
}
const predict = (body: object, token: string | null = asha.token, matchId = 'demo') => {
  const call = request(app).post(`/api/matches/${matchId}/predictions`);
  if (token !== null) void call.set('Authorization', `Bearer ${token}`);
  return call.send(body);
};
const code = (response: { body: unknown }) =>
  (response.body as { error?: { code: string } }).error?.code;
const over = (number: number, change: Partial<PredictInput> = {}): PredictInput => ({
  innings: 1,
  over: number,
  bucket: '6-10',
  ...change,
});

describe('POST /api/matches/:id/predictions', () => {
  it('saves a prediction for an over that has not started', async () => {
    await bowl({ over: 3 });
    const response = await predict(over(4)).expect(201);

    expect(predictionResponseSchema.parse(response.body).prediction).toEqual({
      run: 1,
      innings: 1,
      over: 4,
      bucket: '6-10',
      status: 'open',
      runs: null,
      points: null,
    });
  });

  it('needs a login', async () => {
    expect(code(await predict(over(1), null).expect(401))).toBe('LOGIN_REQUIRED');
  });

  it('locks an over at its first ball, even when that ball is a wide', async () => {
    await predict(over(1)).expect(201);
    await bowl({ over: 2, extra: { kind: 'wide', runs: 1 }, batRuns: 0, scoreLegalBalls: 6 });

    expect(code(await predict(over(2)).expect(409))).toBe('OVER_LOCKED');
    expect(code(await predict(over(1), ravi.token).expect(409))).toBe('OVER_LOCKED');
    await predict(over(3)).expect(201);
  });

  it('keeps the first of many simultaneous predictions, and allows other fans', async () => {
    const attempts = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        predict(over(5, { bucket: i % 2 === 0 ? '0-5' : '11+' })),
      ),
    );

    expect(attempts.filter(({ status }) => status === 201)).toHaveLength(1);
    expect(attempts.filter((r) => code(r) === 'ALREADY_PREDICTED')).toHaveLength(19);
    await predict(over(5), ravi.token).expect(201);
    const { rows } = await db.pool.query('SELECT user_id FROM predictions');
    expect(rows).toHaveLength(2);
  });

  it('waits for a ball that is being saved, and then sees that the over has started', async () => {
    await bowl({ over: 6, ball: 6 });
    const saving = await db.pool.connect();
    try {
      await saving.query('BEGIN');
      await saving.query(
        `INSERT INTO balls (match_id, seq, run, innings, over, ball, striker, non_striker, bowler,
                            bat_runs, score_runs, score_wickets, score_legal_balls)
         VALUES ('demo', 2, 1, 1, 7, 1, 'A1', 'A2', 'B2', 0, 4, 0, 37)`,
      );
      await saving.query(`UPDATE matches SET last_seq = 2 WHERE id = 'demo'`);

      let answered = false;
      const late = predictions.place('demo', asha.id, over(7)).then(
        () => 'placed',
        (error: unknown) => {
          answered = true;
          return (error as { code: string }).code;
        },
      );
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(answered).toBe(false);
      await saving.query('COMMIT');

      expect(await late).toBe('OVER_LOCKED');
    } finally {
      saving.release(true);
    }
  });

  it('opens the second innings, and the next run, while the one before is still on', async () => {
    await bowl({ over: 20 });
    await predict(over(1, { innings: 2 })).expect(201);

    await bowl({ innings: 2, over: 20 });
    expect(code(await predict(over(1)).expect(409))).toBe('OVER_LOCKED');
    const next = await predict(over(1, { run: 2 })).expect(201);
    expect(predictionResponseSchema.parse(next.body).prediction.run).toBe(2);
    expect(code(await predict(over(1, { run: 3 })).expect(409))).toBe('TOO_EARLY');
  });

  it('knows which over follows the end of an innings', async () => {
    await bowl({ over: 14, scoreWickets: 10, end: 'all_out' });
    expect(code(await predict(over(15)).expect(409))).toBe('OVER_LOCKED');
    await predict(over(1, { innings: 2 })).expect(201);

    await bowl({ innings: 2, over: 9, end: 'target_reached' });
    const next = await predict(over(1)).expect(201);
    expect(predictionResponseSchema.parse(next.body).prediction.run).toBe(2);
  });

  it.each([
    [{}],
    [over(0)],
    [over(21)],
    [over(1.5)],
    [{ ...over(1), over: '1' }],
    [{ ...over(1), innings: 3 }],
    [{ ...over(1), bucket: '7' }],
    [{ ...over(1), run: 0 }],
  ])('rejects %j', async (body) => {
    expect(code(await predict(body).expect(400))).toBe('INVALID_INPUT');
  });

  it('answers 404 for an unknown match', async () => {
    expect(code(await predict(over(1), asha.token, 'nope').expect(404))).toBe('MATCH_NOT_FOUND');
  });

  it('limits how often one fan can try, without affecting others', async () => {
    const strict = appWith(2);
    const attempt = (token: string, number: number) =>
      request(strict)
        .post('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${token}`)
        .send(over(number));
    await attempt(asha.token, 1).expect(201);
    await attempt(asha.token, 2).expect(201);

    const refused = await attempt(asha.token, 3).expect(429);
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
    await attempt(ravi.token, 3).expect(201);
  });
});

describe('reading predictions', () => {
  it('shows a fan only their own, newest over first', async () => {
    await predict(over(2)).expect(201);
    await predict(over(3)).expect(201);
    await predict(over(3), ravi.token).expect(201);

    const mine = async (token: string) => {
      const response = await request(app)
        .get('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      return myPredictionsSchema.parse(response.body);
    };
    expect((await mine(asha.token)).predictions.map((p) => p.over)).toEqual([3, 2]);
    expect((await mine(asha.token)).standing).toMatchObject({ rank: 1, points: 0, scored: 0 });
    await request(app).get('/api/matches/demo/predictions').expect(401);
  });

  it('has a public leaderboard that never shows an email address', async () => {
    await predict(over(2)).expect(201);
    const response = await request(app).get('/api/matches/demo/leaderboard').expect(200);

    expect(leaderboardSchema.parse(response.body)).toEqual({
      matchId: 'demo',
      scope: 'overall',
      leaderboard: [{ rank: 1, userId: asha.id, name: 'Asha', points: 0, scored: 0, correct: 0 }],
    });
    expect(response.text).not.toContain('@');
    await request(app).get('/api/matches/demo/leaderboard?scope=nope').expect(400);
    await request(app).get('/api/matches/nope/leaderboard').expect(404);
  });
});
