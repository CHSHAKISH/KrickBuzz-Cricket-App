import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { describe, expect, it } from 'vitest';
import { loadEnv } from './env.js';

const DATABASE_URL = 'postgres://user:hunter2@localhost:5432/app';
const JWT_SECRET = 'x'.repeat(32);
const required = { DATABASE_URL, JWT_SECRET };

describe('loadEnv', () => {
  it('applies defaults when only required settings are given', () => {
    expect(loadEnv(required)).toEqual({
      NODE_ENV: 'development',
      PORT: 3000,
      LOG_LEVEL: 'info',
      TRUSTED_PROXIES: 0,
      DATABASE_URL,
      DATABASE_SSL: 'off',
      REDIS_URL: undefined,
      RENDER_EXTERNAL_URL: 'https://example.com',
      JWT_SECRET,
      ADMIN_EMAIL: undefined,
      ADMIN_PASSWORD: undefined,
    });
  });

  it('converts PORT to a number', () => {
    expect(loadEnv({ ...required, PORT: '8080' }).PORT).toBe(8080);
  });

  it('treats a blank REDIS_URL as not set', () => {
    expect(loadEnv({ ...required, REDIS_URL: '' }).REDIS_URL).toBeUndefined();
  });

  it('runs without AI keys, also when their lines are left empty', () => {
    const keys = { GEMINI_API_KEY: '', GROQ_API_KEY: '' };

    expect(loadEnv({ ...required, ...keys })).toMatchObject({
      GEMINI_API_KEY: undefined,
      GROQ_API_KEY: undefined,
    });
  });

  it('protects the database connection in production unless told otherwise', () => {
    const production = { ...required, NODE_ENV: 'production' };

    expect(loadEnv(production).DATABASE_SSL).toBe('verify');
    expect(loadEnv({ ...production, DATABASE_SSL: '' }).DATABASE_SSL).toBe('verify');
    expect(loadEnv({ ...production, DATABASE_SSL: 'off' }).DATABASE_SSL).toBe('off');
  });

  it('names every invalid setting at once', () => {
    expect(() => loadEnv({ PORT: 'abc', LOG_LEVEL: 'loud' })).toThrow(
      /PORT[\s\S]*LOG_LEVEL[\s\S]*DATABASE_URL/,
    );
  });

  it('never puts a rejected value in the error message', () => {
    const load = () => loadEnv({ DATABASE_URL: 'mysql://user:hunter2@localhost/app' });

    expect(load).toThrow(/DATABASE_URL/);
    expect(load).not.toThrow(/hunter2/);
  });

  it('rejects a short secret, and the example secret in production', () => {
    const example = `dev-only-${'x'.repeat(32)}`;

    expect(() => loadEnv({ DATABASE_URL, JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/);
    expect(() => loadEnv({ DATABASE_URL, JWT_SECRET: example })).not.toThrow();
    expect(() => loadEnv({ DATABASE_URL, JWT_SECRET: example, NODE_ENV: 'production' })).toThrow(
      /JWT_SECRET/,
    );
  });

  it('needs both admin settings or neither, and no example password in production', () => {
    const admin = { ADMIN_EMAIL: 'Boss@Example.com', ADMIN_PASSWORD: 'dev-only-password' };

    expect(loadEnv({ ...required, ...admin }).ADMIN_EMAIL).toBe('boss@example.com');
    expect(() => loadEnv({ ...required, ADMIN_EMAIL: admin.ADMIN_EMAIL })).toThrow(/together/);
    expect(() => loadEnv({ ...required, ...admin, NODE_ENV: 'production' })).toThrow(
      /ADMIN_PASSWORD/,
    );
  });

  it('accepts .env.example as it is', () => {
    const file = new URL('../../../../.env.example', import.meta.url);

    expect(() => loadEnv(parseEnv(readFileSync(file, 'utf8')))).not.toThrow();
  });
});
