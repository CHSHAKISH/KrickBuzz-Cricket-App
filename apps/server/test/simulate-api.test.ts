import { authResponseSchema, ballSchema } from '@krikbuzz/shared';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AuthService } from '../src/application/auth/auth-service.js';
import { syncAdmin } from '../src/application/auth/sync-admin.js';
import { MatchEngine } from '../src/application/match-engine.js';
import { SimulateBalls } from '../src/application/simulate-balls.js';
import { Argon2PasswordHasher } from '../src/infrastructure/auth/argon2-hasher.js';
import { JwtTokenService } from '../src/infrastructure/auth/jwt-token-service.js';
import { InMemoryMessageBus } from '../src/infrastructure/bus/in-memory-bus.js';
import { PostgresBallRepository } from '../src/infrastructure/db/ball-repository.js';
import { PostgresMatchRepository } from '../src/infrastructure/db/match-repository.js';
import { migrate } from '../src/infrastructure/db/migrate.js';
import { PostgresUserRepository } from '../src/infrastructure/db/user-repository.js';
import { createLogger } from '../src/infrastructure/logger.js';
import { createApp } from '../src/interfaces/http/app.js';
import { simulateRouter } from '../src/interfaces/http/simulate.js';
import { createTestDatabase, type TestDatabase } from './database.js';

const responseSchema = z.object({ balls: z.array(ballSchema) });

let db: TestDatabase;
let app: Express;
let engine: MatchEngine;
let adminToken: string;
let fanToken: string;

beforeAll(async () => {
  const logger = createLogger('silent');
  db = await createTestDatabase();
  await migrate(db.pool);
  const users = new PostgresUserRepository(db.pool);
  const passwords = new Argon2PasswordHasher({ memory: 64, passes: 1, parallelism: 1 });
  const auth = new AuthService(users, passwords, new JwtTokenService('s'.repeat(32)));
  const admin = { email: 'admin@example.com', password: 'admin-password' };
  await syncAdmin(users, passwords, logger, admin);
  adminToken = (await auth.login(admin)).token;
  fanToken = authResponseSchema.parse(
    await auth.signup({ email: 'fan@example.com', password: 'fan-password', name: 'Fan' }),
  ).token;

  engine = new MatchEngine('demo', {
    matches: new PostgresMatchRepository(db.pool),
    balls: new PostgresBallRepository(db.pool),
    random: Math.random,
    publisher: new InMemoryMessageBus(),
    log: logger,
  });
  const simulate = new SimulateBalls(new Map([['demo', engine]]));
  app = createApp({ logger, apiRouters: [simulateRouter(auth, simulate)] });
});
afterAll(() => db.drop());

const simulate = (token: string | null, body?: object, matchId = 'demo') => {
  const call = request(app).post(`/api/matches/${matchId}/simulate`);
  if (token !== null) void call.set('Authorization', `Bearer ${token}`);
  return call.send(body);
};

describe('POST /api/matches/:id/simulate', () => {
  it('is for admins only, and changes nothing for anyone else', async () => {
    await simulate(null).expect(401);
    await simulate(fanToken, { balls: 5 }).expect(403);

    const { rows } = await db.pool.query('SELECT last_seq FROM matches');
    expect(rows).toEqual([{ last_seq: 0 }]);
  });

  it('bowls one ball by default, or as many as asked', async () => {
    const one = responseSchema.parse((await simulate(adminToken).expect(200)).body);
    const six = responseSchema.parse((await simulate(adminToken, { balls: 6 }).expect(200)).body);

    expect(one.balls.map(({ seq }) => seq)).toEqual([1]);
    expect(six.balls.map(({ seq }) => seq)).toEqual([2, 3, 4, 5, 6, 7]);
  });

  it('keeps the order right while the live match is also bowling', async () => {
    const live = async () => {
      const seqs: number[] = [];
      for (let i = 0; i < 10; i += 1) seqs.push((await engine.bowl()).seq);
      return seqs;
    };
    const [response, liveSeqs] = await Promise.all([simulate(adminToken, { balls: 10 }), live()]);
    const all = [...responseSchema.parse(response.body).balls.map(({ seq }) => seq), ...liveSeqs];

    expect(all.sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i + 8));
  });

  it('rejects an unreasonable amount and an unknown match', async () => {
    await simulate(adminToken, { balls: 31 }).expect(400);
    await simulate(adminToken, { balls: '3' }).expect(400);
    await simulate(adminToken, {}, 'nope').expect(404);
  });
});
