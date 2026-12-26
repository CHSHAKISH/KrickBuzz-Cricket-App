import { SignJWT, UnsecuredJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { Argon2PasswordHasher } from './argon2-hasher.js';
import { JwtTokenService } from './jwt-token-service.js';

const CHEAP = { memory: 64, passes: 1, parallelism: 1 };

describe('Argon2PasswordHasher', () => {
  it('agrees with the official Argon2 tool', async () => {
    // printf password | argon2 somesalt -id -t 2 -m 16 -p 1 -e
    const reference =
      '$argon2id$v=19$m=65536,t=2,p=1$c29tZXNhbHQ$CTFhFdXPJO1aFaMaO6Mm5c8y7cJHAph8ArZWb2GRPPc';

    expect(await new Argon2PasswordHasher().verify('password', reference)).toBe(true);
    expect(await new Argon2PasswordHasher().verify('Password', reference)).toBe(false);
  });

  it('salts every hash and never contains the password', async () => {
    const hasher = new Argon2PasswordHasher(CHEAP);
    const [one, two] = await Promise.all([hasher.hash('hunter2!'), hasher.hash('hunter2!')]);

    expect(one).not.toBe(two);
    expect(one).not.toContain('hunter2');
    expect(await hasher.verify('hunter2!', one)).toBe(true);
  });

  it('refuses work beyond its queue, then recovers', async () => {
    const hasher = new Argon2PasswordHasher(CHEAP, 2);
    const results = await Promise.allSettled([1, 2, 3].map((n) => hasher.hash(`password-${n}`)));

    expect(results.map(({ status }) => status)).toEqual(['fulfilled', 'fulfilled', 'rejected']);
    await expect(hasher.hash('later')).resolves.toMatch(/^\$argon2id/);
  });
});

describe('JwtTokenService', () => {
  const secret = 'a'.repeat(32);
  const session = { userId: 'user-1', version: 3 };
  const tokens = new JwtTokenService(secret);

  it('accepts its own token', async () => {
    expect(await tokens.verify(await tokens.issue(session))).toEqual(session);
  });

  it('rejects forged, unsigned, expired and foreign tokens', async () => {
    const foreign = await new SignJWT()
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('user-1')
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode(secret));
    const bad = [
      await new JwtTokenService('b'.repeat(32)).issue(session),
      new UnsecuredJWT({ sub: 'user-1' }).setExpirationTime('1h').encode(),
      await new JwtTokenService(secret, -10).issue(session),
      foreign,
      'not-a-token',
    ];

    for (const token of bad) expect(await tokens.verify(token)).toBeNull();
  });
});
