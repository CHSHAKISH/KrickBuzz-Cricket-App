import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { BallFeed } from '../src/application/ball-feed.js';
import type { BallReader, MatchReader } from '../src/application/ports.js';
import { LiveHub, type LiveHubOptions } from '../src/interfaces/ws/live-hub.js';
import { listen, LiveClient, makeBall, makeLeaderboard, refusedStatus } from './live-client.js';
import { eventually } from './eventually.js';

const log = { info: () => undefined, warn: () => undefined, error: () => undefined };

const emptyStore: MatchReader & BallReader = {
  list: () => Promise.resolve([]),
  find: () => Promise.resolve(null),
  listSince: () => Promise.resolve([]),
  listRun: () => Promise.resolve([]),
};
const makeFeed = (matchId: string) =>
  new BallFeed(matchId, emptyStore, emptyStore, log, { keep: 100, silenceMs: 60_000 });

let demo: BallFeed;
let other: BallFeed;
let hub: LiveHub;
let server: Server;
let port: number;

async function start(options: Partial<LiveHubOptions> = {}) {
  demo = makeFeed('demo');
  other = makeFeed('other');
  const feeds = new Map([
    ['demo', demo],
    ['other', other],
  ]);
  hub = new LiveHub(feeds, log, {
    trustedProxies: 0,
    maxConnections: 100,
    maxPerAddress: 100,
    heartbeatMs: 60_000,
    maxBufferedBytes: 1_000_000,
    ...options,
  });
  ({ server, port } = await listen(hub));
}
async function connect(count: number, query = 'matchId=demo') {
  const clients = Array.from({ length: count }, () => new LiveClient(port, query));
  await eventually(() => {
    expect(clients.every(({ welcome }) => welcome)).toBe(true);
  });
  return clients;
}
afterEach(async () => {
  await hub.close(50);
  server.close();
});

describe('LiveHub', () => {
  it('sends each message to every fan of that match, and to nobody else', async () => {
    await start();
    const fans = await connect(20);
    const [stranger] = await connect(1, 'matchId=other');

    demo.receive(makeBall(1));
    demo.receive(makeBall(2));
    other.receive(makeBall(1, 'other'));

    await eventually(() => {
      for (const { seqs } of fans) expect(seqs).toEqual([1, 2]);
      expect(stranger?.balls).toEqual([makeBall(1, 'other')]);
    });
  });

  it('sends the leaderboard to the fans of that match only', async () => {
    await start();
    const fans = await connect(3);
    const [stranger] = await connect(1, 'matchId=other');

    hub.broadcast(makeLeaderboard());
    other.receive(makeBall(1, 'other'));

    await eventually(() => {
      for (const { messages } of fans) expect(messages.at(-1)).toEqual(makeLeaderboard());
      expect(stranger?.messages.map(({ type }) => type)).toEqual(['welcome', 'ball']);
    });
  });

  it.each([
    ['/nope?matchId=demo', 404],
    ['/ws', 400],
    ['/ws?matchId=missing', 404],
    ['/ws?matchId=demo&since=-1', 400],
    ['/ws?matchId=demo&since=abc', 400],
  ])('refuses %s with %i', async (path, status) => {
    await start();

    expect(await refusedStatus(port, path)).toBe(status);
  });

  it('limits connections per address, and frees the place when one leaves', async () => {
    await start({ maxPerAddress: 2 });
    const [first] = await connect(2);
    expect(await refusedStatus(port, '/ws?matchId=demo')).toBe(429);

    first?.socket.close();
    await eventually(() => {
      expect(hub.size).toBe(1);
    });
    await connect(1);
  });

  it('limits connections in total', async () => {
    await start({ maxConnections: 2 });
    await connect(2);

    expect(await refusedStatus(port, '/ws?matchId=demo')).toBe(503);
  });

  it('drops a connection that stops answering, and keeps the others', async () => {
    await start({ heartbeatMs: 40 });
    const silent = new LiveClient(port, 'matchId=demo', { autoPong: false });
    const [healthy] = await connect(1);

    await eventually(() => {
      expect(silent.closeCode).toBe(1006);
    });
    expect(healthy?.closeCode).toBeUndefined();
    expect(hub.size).toBe(1);
  });

  it('closes a connection that sends too much', async () => {
    await start();
    const [flooder, shouter] = await connect(2);

    for (let i = 0; i < 60; i += 1) flooder?.socket.send('x');
    shouter?.socket.send('x'.repeat(2_000));

    await eventually(() => {
      expect([flooder?.closeCode, shouter?.closeCode]).toEqual([1008, 1009]);
    });
  });

  it('drops a fan who cannot keep up, without slowing the others', async () => {
    await start({ maxBufferedBytes: 50_000 });
    const [slow, healthy] = await connect(2);
    slow?.socket.pause();

    let seq = 0;
    while (hub.size === 2 && seq < 100_000) {
      for (let i = 0; i < 500; i += 1) demo.receive(makeBall((seq += 1)));
      // The healthy fan reads between bursts; the paused one does not.
      await eventually(() => {
        expect(healthy?.balls.length).toBe(seq);
      });
    }

    expect(hub.size).toBe(1);
    expect(healthy?.socket.readyState).toBe(healthy?.socket.OPEN);
  }, 30_000);

  it('tells fans to reconnect when the server stops', async () => {
    await start();
    const fans = await connect(3);
    await hub.close();

    expect(hub.size).toBe(0);
    await eventually(() => {
      expect(fans.map(({ closeCode }) => closeCode)).toEqual([1001, 1001, 1001]);
    });
  });
});
