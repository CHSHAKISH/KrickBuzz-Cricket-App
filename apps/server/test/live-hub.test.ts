import type { Server } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LiveHub, type LiveHubOptions } from '../src/interfaces/ws/live-hub.js';
import { listen, LiveClient, makeBall, refusedStatus } from './live-client.js';

const log = { info: () => undefined, warn: () => undefined, error: () => undefined };

let hub: LiveHub;
let server: Server;
let port: number;

async function start(options: Partial<LiveHubOptions> = {}) {
  hub = new LiveHub(['demo', 'other'], log, {
    trustedProxies: 0,
    maxConnections: 100,
    maxPerAddress: 100,
    heartbeatMs: 60_000,
    ...options,
  });
  ({ server, port } = await listen(hub));
}
async function connect(count: number, query = 'matchId=demo') {
  const clients = Array.from({ length: count }, () => new LiveClient(port, query));
  await vi.waitFor(() => {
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

    hub.broadcast(makeBall(1));
    hub.broadcast(makeBall(2));
    hub.broadcast(makeBall(1, 'other'));

    await vi.waitFor(() => {
      for (const { seqs } of fans) expect(seqs).toEqual([1, 2]);
      expect(stranger?.balls).toEqual([makeBall(1, 'other')]);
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
    await vi.waitFor(() => {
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

    await vi.waitFor(() => {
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

    await vi.waitFor(() => {
      expect([flooder?.closeCode, shouter?.closeCode]).toEqual([1008, 1009]);
    });
  });

  it('tells fans to reconnect when the server stops', async () => {
    await start();
    const fans = await connect(3);
    await hub.close();

    expect(hub.size).toBe(0);
    await vi.waitFor(() => {
      expect(fans.map(({ closeCode }) => closeCode)).toEqual([1001, 1001, 1001]);
    });
  });
});
