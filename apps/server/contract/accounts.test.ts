import { describe, expect, it } from 'vitest';
import { ADMIN, call, MAY_WRITE, newAccount, newFan, type Ball, type Fan } from './client.js';

describe('without a login', () => {
  it.each([
    ['predictions', { innings: 1, over: 20, bucket: '0-5' }],
    ['chat', { text: 'Hello' }],
    ['simulate', {}],
  ])('POST /api/matches/demo/%s answers 401', async (path, body) => {
    expect((await call('POST', `/api/matches/demo/${path}`, { body })).status).toBe(401);
  });
});

describe.runIf(MAY_WRITE)('accounts and roles', () => {
  it('signs up and logs in with { token, user }', async () => {
    const account = newAccount();
    const signup = await call<Fan>('POST', '/api/auth/signup', { body: account });
    expect(signup.status).toBe(201);
    expect(signup.body.token).toEqual(expect.any(String));
    expect(signup.body.user).toMatchObject({ email: account.email, name: account.name });

    const { email, password } = account;
    const login = await call<Fan>('POST', '/api/auth/login', { body: { email, password } });
    expect(login.status).toBe(200);
    expect(login.body.user).toEqual(signup.body.user);
    expect(JSON.stringify([signup.body, login.body])).not.toMatch(/password|hash/i);
  });

  it('refuses a wrong password and a second account for the same email', async () => {
    const account = newAccount();
    await call('POST', '/api/auth/signup', { body: account });
    const wrong = { email: account.email, password: 'something-else' };
    expect((await call('POST', '/api/auth/login', { body: wrong })).status).toBe(401);
    expect((await call('POST', '/api/auth/signup', { body: account })).status).toBe(409);
  });

  it('never lets anybody sign up as admin', async () => {
    const { body } = await call<Fan>('POST', '/api/auth/signup', {
      body: { ...newAccount(), role: 'admin' },
    });
    expect(body.user.role).toBe('fan');
  });

  it('POST simulate is for admins only', async () => {
    const { token } = await newFan();
    expect((await call('POST', '/api/matches/demo/simulate', { body: {}, token })).status).toBe(
      403,
    );
  });

  it.runIf(ADMIN.email !== '')('POST simulate bowls balls for an admin', async () => {
    const { body: admin } = await call<Fan>('POST', '/api/auth/login', { body: ADMIN });
    expect(admin.user.role).toBe('admin');
    const { status, body } = await call<{ balls: Ball[] }>('POST', '/api/matches/demo/simulate', {
      body: { balls: 2 },
      token: admin.token,
    });
    expect(status).toBe(200);
    expect(body.balls).toHaveLength(2);
  });
});
