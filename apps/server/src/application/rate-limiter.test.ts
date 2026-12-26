import { describe, expect, it } from 'vitest';
import { RateLimiter, RateLimitError } from './rate-limiter.js';

function setup(options: { limit?: number; maxKeys?: number } = {}) {
  const clock = { time: 1_000_000 };
  const limiter = new RateLimiter({
    limit: 5,
    windowMs: 10_000,
    now: () => clock.time,
    ...options,
  });
  return { clock, limiter };
}
const takeMany = (limiter: RateLimiter, key: string, times: number) => {
  for (let i = 0; i < times; i += 1) limiter.take(key);
};

describe('RateLimiter', () => {
  it('allows the limit, then refuses and says how long to wait', () => {
    const { clock, limiter } = setup();
    takeMany(limiter, 'fan', 5);
    clock.time += 4_000;

    expect(() => {
      limiter.take('fan');
    }).toThrow(expect.objectContaining({ kind: 'rate_limited', retryAfterSeconds: 6 }));
  });

  it('never allows more than the limit in any window, even across a boundary', () => {
    const { clock, limiter } = setup();
    limiter.take('fan');
    clock.time += 9_000;
    takeMany(limiter, 'fan', 4);
    clock.time += 1_500;
    limiter.take('fan');

    expect(() => {
      limiter.take('fan');
    }).toThrow(RateLimitError);
  });

  it('counts each key separately', () => {
    const { limiter } = setup();
    takeMany(limiter, 'one', 5);

    expect(() => {
      limiter.take('two');
    }).not.toThrow();
  });

  it('gives back a refunded action', () => {
    const { limiter } = setup();
    takeMany(limiter, 'fan', 5);
    limiter.refund('fan');
    limiter.refund('nobody');

    expect(() => {
      limiter.take('fan');
    }).not.toThrow();
  });

  it('limits its memory by forgetting the least active key', () => {
    const { limiter } = setup({ limit: 1, maxKeys: 2 });
    limiter.take('a');
    limiter.take('b');
    limiter.take('c');

    expect(() => {
      limiter.take('c');
    }).toThrow(RateLimitError);
    expect(() => {
      limiter.take('a');
    }).not.toThrow();
  });
});
