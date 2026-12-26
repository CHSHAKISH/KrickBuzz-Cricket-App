import type { BallPruner, Log } from './ports.js';

export interface RetentionOptions {
  /** How many recent runs keep every ball. Twelve T20 runs is about two hours. */
  keepRuns: number;
  everyMs: number;
}

/**
 * Deletes balls nobody can still need, so an endless match fits in a small
 * free database. Running it in several processes at once is harmless.
 */
export class RetentionJob {
  private timer: NodeJS.Timeout | undefined;
  private current: Promise<void> = Promise.resolve();

  constructor(
    private readonly balls: BallPruner,
    private readonly log: Log,
    private readonly options: RetentionOptions,
  ) {}

  start(): void {
    if (this.timer) return;
    this.current = this.prune();
    this.timer = setInterval(() => {
      this.current = this.prune();
    }, this.options.everyMs);
  }

  async stop(): Promise<void> {
    clearInterval(this.timer);
    await this.current;
  }

  private async prune(): Promise<void> {
    try {
      const deleted = await this.balls.deleteOldRuns(this.options.keepRuns);
      if (deleted > 0) this.log.info({ deleted }, 'deleted old balls');
    } catch (err) {
      this.log.error({ err }, 'could not delete old balls');
    }
  }
}
