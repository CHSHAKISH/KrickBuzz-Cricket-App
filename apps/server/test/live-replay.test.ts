import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BallFeed } from '../src/application/ball-feed.js';
import { MatchEngine } from '../src/application/match-engine.js';
import { InMemoryMessageBus } from '../src/infrastructure/bus/in-memory-bus.js';
import { PostgresBallRepository } from '../src/infrastructure/db/ball-repository.js';
import { PostgresMatchRepository } from '../src/infrastructure/db/match-repository.js';
import { migrate } from '../src/infrastructure/db/migrate.js';
import { createLogger } from '../src/infrastructure/logger.js';
import { LiveHub } from '../src/interfaces/ws/live-hub.js';
import { createTestDatabase, type TestDatabase } from './database.js';
import { listen, LiveClient } from './live-client.js';
import { eventually } from './eventually.js';

const log = createLogger('silent');

let db: TestDatabase;
let balls: PostgresBallRepository;
let engine: MatchEngine;
let feed: BallFeed;
let hub: LiveHub;
let server: Server;
let port: number;

beforeAll(async () => {
  db = await createTestDatabase();
  await migrate(db.pool);
  const matches = new PostgresMatchRepository(db.pool);
  balls = new PostgresBallRepository(db.pool);
  const bus = new InMemoryMessageBus();
  engine = new MatchEngine('demo', {
    matches,
    balls,
    publisher: bus,
    random: Math.random,
    log,
  });
  // Keeping only 20 in memory makes most replays read the database.
  feed = new BallFeed('demo', matches, balls, log, { keep: 20, silenceMs: 60_000 });
  await feed.start();
  bus.subscribe((message) => {
    if (message.type === 'ball') feed.receive(message);
  });
  hub = new LiveHub(new Map([['demo', feed]]), log, {
    trustedProxies: 0,
    maxConnections: 500,
    maxPerAddress: 500,
    heartbeatMs: 60_000,
    maxBufferedBytes: 1_000_000,
  });
  ({ server, port } = await listen(hub));
  for (let i = 0; i < 60; i += 1) await engine.bowl();
}, 30_000);
afterAll(async () => {
  await hub.close(50);
  server.close();
  feed.stop();
  await db.drop();
});

describe('reconnecting over a real connection', () => {
  it('replays missed balls in order and continues live, for 50 fans at once', async () => {
    const sinceOf = (i: number) => i % 61;
    const fans = Array.from(
      { length: 50 },
      (_, i) => new LiveClient(port, `matchId=demo&since=${sinceOf(i)}`),
    );
    // Bowl while they are still connecting and replaying.
    let last = 0;
    for (let i = 0; i < 30; i += 1) last = (await engine.bowl()).seq;

    await eventually(() => {
      for (const { seqs } of fans) expect(seqs.at(-1)).toBe(last);
    });
    fans.forEach((fan, i) => {
      const since = sinceOf(i);
      expect(fan.seqs).toEqual(Array.from({ length: last - since }, (_, n) => since + 1 + n));
      expect(fan.messages[0]?.type).toBe('welcome');
    });
  });

  it('sends exactly what the REST endpoint would', async () => {
    const fan = new LiveClient(port, 'matchId=demo&since=0');
    const saved = await balls.listSince('demo', 0);
    await eventually(() => {
      expect(fan.balls).toHaveLength(saved.length);
    });

    expect(fan.balls.map(({ seq, at }) => [seq, at])).toEqual(
      saved.map(({ seq, at }) => [seq, at.toISOString()]),
    );
  });

  it('covers a fan who drops out and returns', async () => {
    const before = new LiveClient(port, 'matchId=demo');
    await eventually(() => {
      expect(before.welcome).toBeDefined();
    });
    const first = await engine.bowl();
    await eventually(() => {
      expect(before.seqs).toEqual([first.seq]);
    });
    before.socket.terminate();
    for (let i = 0; i < 7; i += 1) await engine.bowl();

    const after = new LiveClient(port, `matchId=demo&since=${before.seqs.at(-1) ?? 0}`);
    await eventually(() => {
      expect(after.welcome).toBeDefined();
    });
    const last = await engine.bowl();
    await eventually(() => {
      expect(after.seqs.at(-1)).toBe(last.seq);
    });

    expect([...before.seqs, ...after.seqs]).toEqual(
      Array.from({ length: 9 }, (_, i) => first.seq + i),
    );
  });
});
