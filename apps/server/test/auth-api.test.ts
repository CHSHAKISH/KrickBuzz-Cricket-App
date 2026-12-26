import { authResponseSchema } from '@krikbuzz/shared';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthService } from '../src/application/auth/auth-service.js';
import { Argon2PasswordHasher } from '../src/infrastructure/auth/argon2-hasher.js';
import { JwtTokenService } from '../src/infrastructure/auth/jwt-token-service.js';
import { migrate } from '../src/infrastructure/db/migrate.js';
import { PostgresUserRepository } from '../src/infrastructure/db/user-repository.js';
import { createLogger } from '../src/infrastructure/logger.js';
import { createApp } from '../src/interfaces/http/app.js';
import { authRouter } from '../src/interfaces/http/auth.js';
import { createTestDatabase, type TestDatabase } from './database.js';

let db: TestDatabase;
let app: Express;

beforeAll(async () => {
  db = await createTestDatabase();
  await migrate(db.pool);
  const auth = new AuthService(
    new PostgresUserRepository(db.pool),
    new Argon2PasswordHasher({ memory: 64, passes: 1, parallelism: 1 }),
    new JwtTokenService('s'.repeat(32)),
  );
  app = createApp({ logger: createLogger('silent'), apiRouters: [authRouter(auth)] });
});
afterAll(() => db.drop());

const fan = { email: 'asha@example.com', password: 'cover-drive-4', name: 'Asha' };
const signup = (body: object) => request(app).post('/api/auth/signup').send(body);
const login = (body: object) => request(app).post('/api/auth/login').send(body);
const me = (token: string) => request(app).get('/api/auth/me').set('Authorization', token);

describe('sign up and log in', () => {
  it('signs up, logs in and recognises the token', async () => {
    const created = authResponseSchema.parse((await signup(fan).expect(201)).body);
    const loggedIn = authResponseSchema.parse(
      (await login({ email: ' ASHA@Example.com ', password: fan.password }).expect(200)).body,
    );

    expect(created.user).toMatchObject({ email: fan.email, name: 'Asha', role: 'fan' });
    expect(loggedIn.user).toEqual(created.user);
    expect((await me(`Bearer ${loggedIn.token}`).expect(200)).body).toEqual({
      user: created.user,
    });
  });

  it('never returns or stores the password in readable form', async () => {
    const response = await signup({ ...fan, email: 'private@example.com' });
    const { rows } = await db.pool.query<{ row: string }>('SELECT users::text AS row FROM users');

    expect(response.text).not.toMatch(/cover-drive|argon2/);
    expect(rows.some(({ row }) => row.includes('cover-drive'))).toBe(false);
  });

  it('ignores an attempt to sign up as an admin', async () => {
    const response = await signup({ ...fan, email: 'sneaky@example.com', role: 'admin' });

    expect(response.body).toMatchObject({ user: { role: 'fan' } });
  });

  it('allows only one account per email, even with simultaneous requests', async () => {
    const attempts = ['Race@example.com', 'race@example.com', 'RACE@example.com'];
    const responses = await Promise.all(attempts.map((email) => signup({ ...fan, email })));

    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409, 409]);
  });

  it('gives the same answer for a wrong password and an unknown email', async () => {
    const wrong = await login({ email: fan.email, password: 'wrong-password' }).expect(401);
    const unknown = await login({ email: 'nobody@example.com', password: 'x' }).expect(401);
    const summary = ({ body }: request.Response) => {
      const { error } = body as { error: { code: string; message: string } };
      return [error.code, error.message];
    };

    expect(summary(wrong)).toEqual(summary(unknown));
    expect(summary(wrong)[0]).toBe('INVALID_CREDENTIALS');
  });

  it.each([
    ['a bad email', { ...fan, email: 'asha' }, /email/],
    ['a short password', { ...fan, password: 'short' }, /password/],
    ['a blank name', { ...fan, name: '   ' }, /name/],
    ['a name with a line break', { ...fan, name: 'Asha\nAdmin' }, /name/],
    ['a list instead of text', { ...fan, email: ['a@example.com'] }, /email/],
  ])('rejects %s', async (_name, body, message) => {
    const response = await signup(body).expect(400);
    const { error } = response.body as { error: { code: string; message: string } };

    expect(error.code).toBe('INVALID_INPUT');
    expect(error.message).toMatch(message);
  });

  it('rejects a request without a body', async () => {
    await request(app).post('/api/auth/login').expect(400);
  });

  it.each(['', 'Bearer', 'Bearer abc.def.ghi', 'Basic abc'])('refuses token %j', async (token) => {
    const response = await me(token).expect(401);

    expect(response.headers['www-authenticate']).toBe('Bearer');
  });

  it('stops accepting a token as soon as the account is removed', async () => {
    const response = await signup({ ...fan, email: 'leaving@example.com' });
    const { token, user } = authResponseSchema.parse(response.body);
    await db.pool.query('DELETE FROM users WHERE id = $1', [user.id]);

    await me(`Bearer ${token}`).expect(401);
  });
});
