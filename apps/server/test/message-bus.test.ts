import { randomUUID } from 'node:crypto';
import { createClient } from 'redis';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MessageBus } from '../src/application/ports.js';
import { InMemoryMessageBus } from '../src/infrastructure/bus/in-memory-bus.js';
import { RedisMessageBus } from '../src/infrastructure/bus/redis-bus.js';
import { makeBall, makeLeaderboard } from './live-client.js';
import { eventually } from './eventually.js';

const url = process.env.TEST_REDIS_URL ?? 'redis://localhost:6379';
const silent = { info: () => undefined, warn: () => undefined, error: () => undefined };

const open: RedisMessageBus[] = [];
async function redisBus(channel = `test:${randomUUID()}`, log = silent) {
  const bus = new RedisMessageBus({ url, channel, log });
  open.push(bus);
  bus.start();
  await eventually(() => {
    expect(bus.isReady).toBe(true);
  });
  return bus;
}
function collect(bus: MessageBus) {
  const seqs: number[] = [];
  const stop = bus.subscribe((message) => {
    if (message.type === 'ball') seqs.push(message.seq);
  });
  return { seqs, stop };
}
afterEach(async () => {
  await Promise.all(open.splice(0).map((bus) => bus.close()));
});

// Both kinds must behave the same, so the rest of the app never needs to know which it has.
describe.each([
  ['InMemoryMessageBus', () => Promise.resolve<MessageBus>(new InMemoryMessageBus())],
  ['RedisMessageBus', () => redisBus() as Promise<MessageBus>],
])('%s', (_name, create) => {
  it('delivers each message once, in order, to every subscriber', async () => {
    const bus = await create();
    const [one, two] = [collect(bus), collect(bus)];
    for (const seq of [1, 2, 3]) bus.publish(makeBall(seq));

    // Long enough for a copy to come back from Redis, if it wrongly did.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(one.seqs).toEqual([1, 2, 3]);
    expect(two.seqs).toEqual([1, 2, 3]);
  });

  it('stops delivering after unsubscribing', async () => {
    const bus = await create();
    const { seqs, stop } = collect(bus);
    bus.publish(makeBall(1));
    stop();
    bus.publish(makeBall(2));

    expect(seqs).toEqual([1]);
  });
});

describe('RedisMessageBus between servers', () => {
  it('passes messages in both directions', async () => {
    const channel = `test:${randomUUID()}`;
    const [a, b] = await Promise.all([redisBus(channel), redisBus(channel)]);
    const [seenByA, seenByB] = [collect(a), collect(b)];
    a.publish(makeBall(1));
    await eventually(() => {
      expect(seenByB.seqs).toEqual([1]);
    });
    b.publish(makeBall(2));

    await eventually(() => {
      expect([seenByA.seqs, seenByB.seqs]).toEqual([
        [1, 2],
        [1, 2],
      ]);
    });
  });

  it('passes on more than balls', async () => {
    const channel = `test:${randomUUID()}`;
    const [a, b] = await Promise.all([redisBus(channel), redisBus(channel)]);
    const received: unknown[] = [];
    b.subscribe((message) => received.push(message));
    a.publish(makeLeaderboard());

    await eventually(() => {
      expect(received).toEqual([makeLeaderboard()]);
    });
  });

  it('ignores messages it cannot read', async () => {
    const channel = `test:${randomUUID()}`;
    const bus = await redisBus(channel);
    const { seqs } = collect(bus);
    const raw = createClient({ url });
    await raw.connect();
    for (const text of ['not json', '{}', '{"origin":"x","message":{"type":"ball"}}']) {
      await raw.publish(channel, text);
    }
    await raw.publish(channel, JSON.stringify({ origin: 'x', message: makeBall(9) }));
    raw.destroy();

    await eventually(() => {
      expect(seqs).toEqual([9]);
    });
  });

  it('keeps serving its own fans when Redis is unreachable, and logs it once', async () => {
    const error = vi.fn();
    const bus = new RedisMessageBus({ url: 'redis://localhost:1', log: { ...silent, error } });
    const { seqs } = collect(bus);
    bus.start();
    await eventually(() => {
      expect(error).toHaveBeenCalled();
    });
    bus.publish(makeBall(1));
    await new Promise((resolve) => setTimeout(resolve, 900));

    expect(seqs).toEqual([1]);
    expect(error).toHaveBeenCalledTimes(1);
    await bus.close();
  });
});
