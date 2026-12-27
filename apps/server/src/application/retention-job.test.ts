import { describe, expect, it, vi } from 'vitest';
import type { BallPruner, ChatPruner } from './ports.js';
import { RetentionJob } from './retention-job.js';

const log = { info: () => undefined, warn: () => undefined, error: () => undefined };

describe('RetentionJob', () => {
  it('runs at once, repeats, survives a failure and stops', async () => {
    const deleteOldRuns = vi
      .fn<BallPruner['deleteOldRuns']>()
      .mockResolvedValue(0)
      .mockRejectedValueOnce(new Error('database down'));
    const deleteOldMessages = vi.fn<ChatPruner['deleteOldMessages']>().mockResolvedValue(0);
    const job = new RetentionJob({ deleteOldRuns }, { deleteOldMessages }, log, {
      keepRuns: 12,
      keepMessages: 500,
      everyMs: 5,
    });

    job.start();
    await vi.waitFor(() => {
      expect(deleteOldRuns.mock.calls.length).toBeGreaterThan(2);
    });
    await job.stop();
    const total = deleteOldRuns.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 25));

    expect(deleteOldRuns).toHaveBeenCalledTimes(total);
    expect(deleteOldRuns).toHaveBeenCalledWith(12);
    // The chat is cleaned up too, even when the balls could not be.
    expect(deleteOldMessages).toHaveBeenCalledTimes(total);
    expect(deleteOldMessages).toHaveBeenCalledWith(500);
  });
});
