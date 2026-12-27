import { Router } from 'express';
import { pino } from 'pino';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { AppError } from '../../application/errors.js';
import { createLogger } from '../../infrastructure/logger.js';
import { createApp } from './app.js';
import { healthRouter } from './health.js';

function buildApp() {
  const probe = Router();
  probe.post('/echo', (req, res) => {
    res.json(req.body);
  });
  probe.get('/conflict', () => {
    throw new AppError('conflict', 'OVER_LOCKED', 'This over has started.');
  });
  probe.get('/crash', async () => {
    await Promise.reject(new Error('password=hunter2'));
  });
  return createApp({ logger: createLogger('silent'), apiRouters: [healthRouter(), probe] });
}

describe('HTTP app', () => {
  it('reports health exactly as the contract requires', async () => {
    const response = await request(buildApp()).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  it('returns a JSON error for unknown routes', async () => {
    const response = await request(buildApp()).get('/api/nope');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: {
        code: 'ROUTE_NOT_FOUND',
        message: 'This endpoint does not exist.',
        requestId: response.headers['x-request-id'],
      },
    });
  });

  it('maps an expected failure to its status and code', async () => {
    const response = await request(buildApp()).get('/api/conflict');

    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ error: { code: 'OVER_LOCKED' } });
  });

  it('hides the details of an unexpected failure', async () => {
    const response = await request(buildApp()).get('/api/crash');

    expect(response.status).toBe(500);
    expect(response.body).toMatchObject({ error: { code: 'INTERNAL_ERROR' } });
    expect(response.text).not.toContain('hunter2');
  });

  it('rejects malformed JSON with 400', async () => {
    const response = await request(buildApp())
      .post('/api/echo')
      .set('Content-Type', 'application/json')
      .send('{"broken":');

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ error: { code: 'BAD_REQUEST' } });
  });

  it('rejects an oversized body with 413', async () => {
    const response = await request(buildApp())
      .post('/api/echo')
      .send({ text: 'x'.repeat(20_000) });

    expect(response.status).toBe(413);
    expect(response.body).toMatchObject({ error: { code: 'BODY_TOO_LARGE' } });
  });

  it('logs each request without the address, token or browser of the visitor', async () => {
    const lines: string[] = [];
    const logger = pino({ level: 'info' }, { write: (line: string) => lines.push(line) });

    await request(createApp({ logger, apiRouters: [] }))
      .get('/api/nope')
      .set({
        'X-Forwarded-For': '203.0.113.7',
        Authorization: 'Bearer abc',
        'User-Agent': 'Phone',
      });

    expect(lines).toHaveLength(1);
    // Exact, so any extra detail about the visitor fails the test.
    const { req, res } = JSON.parse(lines[0] ?? '') as Record<string, unknown>;
    expect(req).toEqual({ id: expect.any(String) as string, method: 'GET', url: '/api/nope' });
    expect(res).toEqual({ statusCode: 404 });
  });

  it('sends security headers and does not reveal the framework', async () => {
    const response = await request(buildApp()).get('/api/health');

    expect(response.headers['content-security-policy']).toContain("default-src 'self'");
    expect(response.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(response.headers['content-security-policy']).not.toContain('unsafe-inline');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers).toHaveProperty('strict-transport-security');
    expect(response.headers['permissions-policy']).toContain('microphone=(self), camera=()');
    expect(response.headers).not.toHaveProperty('x-powered-by');
  });
});
