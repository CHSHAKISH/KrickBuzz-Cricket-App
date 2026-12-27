import { alertKeySchema, type Ball } from '@krikbuzz/shared';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PushSender } from '../src/application/ports.js';
import { RateLimiter } from '../src/application/rate-limiter.js';
import { WicketAlerts, type WicketAlertsOptions } from '../src/application/wicket-alerts.js';
import { PostgresAlertRepository } from '../src/infrastructure/db/alert-repository.js';
import { PostgresMatchRepository } from '../src/infrastructure/db/match-repository.js';
import { migrate } from '../src/infrastructure/db/migrate.js';
import { createLogger } from '../src/infrastructure/logger.js';
import { alertsRouter } from '../src/interfaces/http/alerts.js';
import { createApp } from '../src/interfaces/http/app.js';
import { createTestDatabase, type TestDatabase } from './database.js';

const logger = createLogger('silent');
const send = vi.fn<PushSender['send']>();
const sender: PushSender = { publicKey: 'our-key', send };
const phone = (name: string) => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
  keys: { p256dh: 'B'.repeat(87), auth: 'C'.repeat(22) },
});

let db: TestDatabase;
let app: Express;
let alerts: WicketAlerts;

function create(options: Partial<WicketAlertsOptions> = {}) {
  return new WicketAlerts(
    new PostgresMatchRepository(db.pool),
    new PostgresAlertRepository(db.pool),
    sender,
    logger,
    { gapMs: 60_000, maxPhones: 100, ...options },
  );
}
const appFor = (service: WicketAlerts, limit = 100) =>
  createApp({
    logger,
    apiRouters: [alertsRouter(service, new RateLimiter({ limit, windowMs: 60_000 }))],
  });
const turnOn = (body: object, to = app, matchId = 'demo') =>
  request(to).post(`/api/matches/${matchId}/alerts`).send(body);
const saved = async () =>
  (await db.pool.query<{ endpoint: string; run: number }>('SELECT * FROM push_subscriptions')).rows;

const wicket = (change: Partial<Ball> = {}): Ball => ({
  type: 'ball',
  matchId: 'demo',
  seq: 7,
  run: 1,
  innings: 1,
  over: 2,
  ball: 1,
  legal: true,
  striker: 'A Bat',
  nonStriker: 'B Bat',
  bowler: 'C Quick',
  runs: 0,
  batRuns: 0,
  extra: null,
  wicket: { kind: 'bowled', player: 'A Bat', fielder: null },
  score: { runs: 12, wickets: 1, legalBalls: 7, overs: '1.1', runRate: 10.29, target: null },
  commentary: 'Bowled!',
  at: new Date().toISOString(),
  ...change,
});
async function fall(change: Partial<Ball> = {}, on = alerts) {
  on.onBall(wicket(change));
  await on.settled();
}

beforeAll(async () => {
  db = await createTestDatabase();
  await migrate(db.pool);
});
afterAll(() => db.drop());
beforeEach(async () => {
  send.mockReset().mockResolvedValue('sent');
  await db.pool.query('TRUNCATE push_subscriptions; DELETE FROM innings');
  alerts = create();
  app = appFor(alerts);
});

describe('wicket alerts', () => {
  it('gives browsers our key', async () => {
    const response = await request(app).get('/api/alerts/key').expect(200);
    expect(alertKeySchema.parse(response.body)).toEqual({ publicKey: 'our-key' });
  });

  it('tells a phone about a wicket, with the score', async () => {
    const response = await turnOn(phone('a')).expect(201);
    await fall();

    expect(response.body).toEqual({ run: 1 });
    expect(send).toHaveBeenCalledOnce();
    const [to, payload = ''] = send.mock.calls[0] ?? [];
    expect(to).toEqual(phone('a'));
    expect(JSON.parse(payload)).toEqual({
      title: expect.stringMatching(/^Wicket! [A-Z]{2} 12\/1 \(1\.1\)$/) as string,
      body: 'A Bat is out, bowled. Bowler: C Quick.',
    });
  });

  it('says nothing about other balls', async () => {
    await turnOn(phone('a'));
    await fall({ wicket: null });
    expect(send).not.toHaveBeenCalled();
  });

  it('waits before the next alert, also when it is turned off and on again', async () => {
    await turnOn(phone('a'));
    await fall();
    await turnOn(phone('a'));
    await fall({ seq: 8 });
    expect(send).toHaveBeenCalledOnce();

    await turnOn(phone('new'));
    await fall({ seq: 9 });
    expect(send.mock.lastCall?.[0]).toEqual(phone('new'));
  });

  it('sends again after the waiting time', async () => {
    const quick = create({ gapMs: 50 });
    await turnOn(phone('a'));
    await fall({}, quick);
    await new Promise((resolve) => setTimeout(resolve, 80));
    await fall({ seq: 8 }, quick);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('alerts each phone once when two servers see wickets at the same moment', async () => {
    await Promise.all(Array.from({ length: 30 }, (_, index) => turnOn(phone(`p${index}`))));
    const other = create();
    await Promise.all([fall({ seq: 7 }), fall({ seq: 8 }, other)]);
    expect(new Set(send.mock.calls.map(([{ endpoint }]) => endpoint)).size).toBe(30);
    expect(send).toHaveBeenCalledTimes(30);
  });

  it('ends with the match, and forgets the phone', async () => {
    await turnOn(phone('a'));
    await fall({ run: 2 });
    expect(send).not.toHaveBeenCalled();
    expect(await saved()).toEqual([]);
  });

  it('is for the next match when this one has just ended', async () => {
    await db.pool.query(
      `INSERT INTO innings (match_id, run, innings, batting_team, bowling_team, target, runs,
                            wickets, legal_balls, end_reason)
       VALUES ('demo', 1, 1, 'a', 'b', NULL, 9, 10, 30, 'all_out'),
              ('demo', 1, 2, 'b', 'a', 10, 10, 0, 6, 'target_reached')`,
    );
    const response = await turnOn(phone('a')).expect(201);
    expect(response.body).toEqual({ run: 2 });
  });

  it('can be turned off, any number of times', async () => {
    await turnOn(phone('a'));
    const { endpoint } = phone('a');
    for (let count = 0; count < 2; count += 1) {
      await request(app).delete('/api/matches/demo/alerts').send({ endpoint }).expect(200);
    }
    await fall();
    expect(send).not.toHaveBeenCalled();
  });

  it('forgets a phone that is gone, but not one with a short problem', async () => {
    await turnOn(phone('gone'));
    await turnOn(phone('busy'));
    send.mockImplementation(({ endpoint }) =>
      Promise.resolve(endpoint.endsWith('gone') ? 'gone' : 'failed'),
    );
    await fall();
    expect((await saved()).map(({ endpoint }) => endpoint)).toEqual([phone('busy').endpoint]);
  });

  it('never lets our server call an address of the caller’s choice', async () => {
    const endpoint = 'https://169.254.169.254/latest/meta-data';
    const response = await turnOn({ ...phone('a'), endpoint }).expect(400);
    expect(response.body).toMatchObject({ error: { code: 'UNKNOWN_PUSH_SERVICE' } });
    expect(await saved()).toEqual([]);
  });

  it.each([
    {},
    { endpoint: phone('a').endpoint },
    { ...phone('a'), endpoint: 'nonsense' },
    { ...phone('a'), endpoint: `${phone('a').endpoint}${'x'.repeat(1_000)}` },
    { ...phone('a'), keys: { p256dh: 'short', auth: 'short' } },
  ])('rejects bad input (%#)', async (body) => {
    await turnOn(body).expect(400);
  });

  it('returns 404 for an unknown match', async () => {
    await turnOn(phone('a'), app, 'nothing').expect(404);
  });

  it('stops floods and invented phones', async () => {
    const strict = appFor(alerts, 1);
    await turnOn(phone('a'), strict).expect(201);
    await turnOn(phone('b'), strict).expect(429);

    const small = appFor(create({ maxPhones: 1 }));
    const response = await turnOn(phone('c'), small).expect(503);
    expect(response.body).toMatchObject({ error: { code: 'ALERTS_FULL' } });
  });
});
