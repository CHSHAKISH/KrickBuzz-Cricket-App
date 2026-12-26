import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { describe, expect, it } from 'vitest';
import { loadEnv } from './env.js';

const DATABASE_URL = 'postgres://user:hunter2@localhost:5432/app';

describe('loadEnv', () => {
  it('applies defaults when only required settings are given', () => {
    expect(loadEnv({ DATABASE_URL })).toEqual({
      NODE_ENV: 'development',
      PORT: 3000,
      LOG_LEVEL: 'info',
      DATABASE_URL,
      REDIS_URL: undefined,
    });
  });

  it('converts PORT to a number', () => {
    expect(loadEnv({ DATABASE_URL, PORT: '8080' }).PORT).toBe(8080);
  });

  it('treats a blank REDIS_URL as not set', () => {
    expect(loadEnv({ DATABASE_URL, REDIS_URL: '' }).REDIS_URL).toBeUndefined();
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

  it('accepts .env.example as it is', () => {
    const file = new URL('../../../../.env.example', import.meta.url);

    expect(() => loadEnv(parseEnv(readFileSync(file, 'utf8')))).not.toThrow();
  });
});
