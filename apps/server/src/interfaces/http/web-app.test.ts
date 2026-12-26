import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createLogger } from '../../infrastructure/logger.js';
import { createApp } from './app.js';
import { healthRouter } from './health.js';
import { webApp } from './web-app.js';

const SCRIPT = 'console.log("howzat");'.repeat(20);
let root: string;
let app: Express;

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'krikbuzz-web-'));
  const site = join(root, 'site');
  mkdirSync(join(site, 'assets'), { recursive: true });
  writeFileSync(join(root, 'secret.json'), '{"password":"hunter2"}');
  writeFileSync(join(site, 'index.html'), '<!doctype html><title>Krikbuzz Live</title>');
  writeFileSync(join(site, 'assets', 'app-1a2b.js'), SCRIPT);
  writeFileSync(join(site, 'assets', 'app-1a2b.js.gz'), gzipSync(SCRIPT));
  app = createApp({
    logger: createLogger('silent'),
    apiRouters: [healthRouter()],
    webApp: webApp(site),
  });
});
afterAll(() => {
  rmSync(root, { recursive: true });
});

describe('web app hosting', () => {
  it.each(['/', '/scorecard', '/login'])('opens the app at %s', async (path) => {
    const response = await request(app).get(path).expect(200);

    expect(response.text).toContain('Krikbuzz Live');
    expect(response.headers['cache-control']).toBe('no-cache');
    expect(response.headers['content-security-policy']).toContain("default-src 'self'");
  });

  it('sends the compressed copy, and lets browsers keep it for good', async () => {
    const response = await request(app).get('/assets/app-1a2b.js').expect(200);

    expect(response.headers).toMatchObject({
      'content-encoding': 'gzip',
      'content-type': 'text/javascript; charset=utf-8',
      'cache-control': 'public, max-age=31536000, immutable',
    });
    // Supertest unpacks it again.
    expect(response.text).toBe(SCRIPT);
  });

  it('sends the original to a client that cannot unpack', async () => {
    const response = await request(app)
      .get('/assets/app-1a2b.js')
      .set('Accept-Encoding', 'identity')
      .expect(200);

    expect(response.headers).not.toHaveProperty('content-encoding');
    expect(response.text).toBe(SCRIPT);
  });

  it('answers 304 when nothing has changed', async () => {
    const { headers } = await request(app).get('/');

    await request(app)
      .get('/')
      .set('If-None-Match', headers.etag ?? '')
      .expect(304);
  });

  it.each(['/api/nope', '/assets/old-9z.js', '/../secret.json', '/%2e%2e/secret.json'])(
    'does not answer %s with a page or a private file',
    async (path) => {
      const response = await request(app).get(path).expect(404);

      expect(response.body).toMatchObject({ error: { code: 'ROUTE_NOT_FOUND' } });
      expect(response.text).not.toContain('hunter2');
    },
  );

  it('fails at start-up when the app was not built', () => {
    expect(() => webApp(join(root, 'missing'))).toThrow(/No web app/);
  });
});
