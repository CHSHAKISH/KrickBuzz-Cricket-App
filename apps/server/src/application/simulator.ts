import { setTimeout as delay } from 'node:timers/promises';
import type { Log, SimulatorLease } from './ports.js';

export interface SimulatorOptions {
  matchId: string;
  /** Unique per process. */
  holder: string;
  intervalMs: number;
  leaseTtlMs: number;
  /** Pause after an error, or while another process holds the lease. */
  retryMs: number;
}

/** Keeps a match live by bowling on a fixed rhythm, in one process at a time. */
export class Simulator {
  private readonly abort = new AbortController();
  private loop: Promise<void> | undefined;

  constructor(
    private readonly engine: { bowl(): Promise<unknown> },
    private readonly lease: SimulatorLease,
    private readonly log: Log,
    private readonly options: SimulatorOptions,
  ) {}

  start(): void {
    this.loop ??= this.run();
  }

  /** Lets the ball in progress finish, then frees the lease so another process can take over. */
  async stop(): Promise<void> {
    this.abort.abort();
    await this.loop;
    await this.lease.release(this.options.matchId, this.options.holder);
  }

  private async run(): Promise<void> {
    const { matchId, holder, intervalMs, leaseTtlMs, retryMs } = this.options;
    let holding = false;
    let renewedAt = 0;
    let due = 0;

    while (!this.abort.signal.aborted) {
      try {
        const now = performance.now();
        if (!holding || now - renewedAt >= leaseTtlMs / 3) {
          const acquired = await this.lease.acquire(matchId, holder, leaseTtlMs);
          if (acquired !== holding) this.log.info({ matchId, acquired }, 'simulator lease changed');
          if (acquired && !holding) due = now;
          holding = acquired;
          renewedAt = now;
        }
        if (!holding) {
          await this.sleep(retryMs);
          continue;
        }
        await this.engine.bowl();
        // Counting from the due time stops small delays adding up. If we are very
        // late, carry on from now instead of rushing out several balls at once.
        due = Math.max(due + intervalMs, performance.now());
        await this.sleep(due - performance.now());
      } catch (err) {
        this.log.error({ err, matchId }, 'simulator could not bowl');
        holding = false;
        await this.sleep(retryMs);
      }
    }
  }

  private async sleep(ms: number): Promise<void> {
    await delay(Math.max(0, ms), undefined, { signal: this.abort.signal }).catch(() => undefined);
  }
}
