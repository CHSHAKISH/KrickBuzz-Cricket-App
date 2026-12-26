import { describe, expect, it, vi } from 'vitest';
import type { SimulatorLease } from './ports.js';
import { Simulator } from './simulator.js';

const log = { info: () => undefined, warn: () => undefined, error: () => undefined };
const options = { matchId: 'demo', intervalMs: 5, leaseTtlMs: 1_000, retryMs: 5 };

function sharedLease(): SimulatorLease {
  let current: string | undefined;
  return {
    acquire: (_matchId, holder) => {
      current ??= holder;
      return Promise.resolve(current === holder);
    },
    release: (_matchId, holder) => {
      if (current === holder) current = undefined;
      return Promise.resolve();
    },
  };
}

describe('Simulator', () => {
  it('bowls repeatedly until it is stopped', async () => {
    const bowl = vi.fn(() => Promise.resolve());
    const simulator = new Simulator({ bowl }, sharedLease(), log, { ...options, holder: 'one' });

    simulator.start();
    simulator.start();
    await vi.waitFor(() => {
      expect(bowl.mock.calls.length).toBeGreaterThan(3);
    });
    await simulator.stop();
    const total = bowl.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(bowl).toHaveBeenCalledTimes(total);
  });

  it('keeps going after a failure', async () => {
    const bowl = vi.fn(() => Promise.resolve()).mockRejectedValueOnce(new Error('database down'));
    const simulator = new Simulator({ bowl }, sharedLease(), log, { ...options, holder: 'one' });

    simulator.start();
    await vi.waitFor(() => {
      expect(bowl.mock.calls.length).toBeGreaterThan(2);
    });
    await simulator.stop();
  });

  it('runs in one process, and hands over when that process stops', async () => {
    const lease = sharedLease();
    const first = vi.fn(() => Promise.resolve());
    const second = vi.fn(() => Promise.resolve());
    const one = new Simulator({ bowl: first }, lease, log, { ...options, holder: 'one' });
    const two = new Simulator({ bowl: second }, lease, log, { ...options, holder: 'two' });

    one.start();
    two.start();
    await vi.waitFor(() => {
      expect(first.mock.calls.length).toBeGreaterThan(3);
    });
    expect(second).not.toHaveBeenCalled();

    await one.stop();
    await vi.waitFor(() => {
      expect(second.mock.calls.length).toBeGreaterThan(1);
    });
    await two.stop();
  });
});
