import { authResponseSchema } from '@krikbuzz/shared';
import { Router, type Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthService } from '../src/application/auth/auth-service.js';
import { syncAdmin } from '../src/application/auth/sync-admin.js';
import { Argon2PasswordHasher } from '../src/infrastructure/auth/argon2-hasher.js';
import { JwtTokenService } from '../src/infrastructure/auth/jwt-token-service.js';
import { migrate } from '../src/infrastructure/db/migrate.js';
import { PostgresUserRepository } from '../src/infrastructure/db/user-repository.js';
import { createLogger } from '../src/infrastructure/logger.js';
import { createApp } from '../src/interfaces/http/app.js';
import { authRouter } from '../src/interfaces/http/auth.js';
import { requireRole, requireUser } from '../src/interfaces/http/authenticate.js';
import { createTestDatabase, type TestDatabase } from './database.js';
import { testLimits } from './limits.js';

const logger = createLogger('silent');
const passwords = new Argon2PasswordHasher({ memory: 64, passes: 1, parallelism: 1 });
const admin = { email: 'admin@example.com', password: 'first-admin-password' };

let db: TestDatabase;
let app: Express;
let users: PostgresUserRepository;

beforeAll(async () => {
  db = await createTestDatabase();
  await migrate(db.pool);
  users = new PostgresUserRepository(db.pool);
  const auth = new AuthService(users, passwords, new JwtTokenService('s'.repeat(32)));
  const secret = Router().get('/secret', requireUser(auth), requireRole('admin'), (_req, res) => {
    res.json({ ok: true });
  });
  app = createApp({ logger, apiRouters: [authRouter(auth, testLimits()), secret] });
});
afterAll(() => db.drop());

const sync = (credentials = admin) => syncAdmin(users, passwords, logger, credentials);
const secretWith = (token: string) =>
  request(app).get('/api/secret').set('Authorization', `Bearer ${token}`);
async function enter(path: 'signup' | 'login', email: string, password: string) {
  const response = await request(app)
    .post(`/api/auth/${path}`)
    .send({ email, password, name: 'Someone' });
  return authResponseSchema.parse(response.body);
}

describe('roles', () => {
  it('gives nothing to a stranger who registered the admin email first', async () => {
    const squatter = await enter('signup', admin.email, 'squatter-password');
    await secretWith(squatter.token).expect(403);

    await sync();

    // Without session versions, this old token would now have admin rights.
    await secretWith(squatter.token).expect(401);
    await request(app)
      .post('/api/auth/login')
      .send({ email: admin.email, password: 'squatter-password' })
      .expect(401);
  });

  it('lets the admin in, and keeps them logged in across restarts', async () => {
    const { token, user } = await enter('login', admin.email, admin.password);
    await sync();

    expect(user.role).toBe('admin');
    await secretWith(token).expect(200);
  });

  it('refuses fans with 403 and visitors with 401', async () => {
    const fan = await enter('signup', 'fan@example.com', 'fan-password');

    expect((await secretWith(fan.token).expect(403)).body).toMatchObject({
      error: { code: 'FORBIDDEN' },
    });
    await request(app).get('/api/secret').expect(401);
  });

  it('cancels old tokens when the admin password or account changes', async () => {
    const before = await enter('login', admin.email, admin.password);
    await sync({ ...admin, password: 'second-admin-password' });
    await secretWith(before.token).expect(401);

    const current = await enter('login', admin.email, 'second-admin-password');
    await sync({ email: 'new-admin@example.com', password: 'third-admin-password' });
    await secretWith(current.token).expect(401);
    expect((await enter('login', admin.email, 'second-admin-password')).user.role).toBe('fan');
  });
});
