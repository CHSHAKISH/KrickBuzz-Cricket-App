export interface CircuitBreakerOptions {
  /** Failures in a row before we stop trying. */
  threshold: number;
  pauseMs: number;
  now?: () => number;
}

/**
 * Stops calling a model that keeps failing, so fans do not wait for it each time.
 * After the pause one call may try again; if it fails, the pause starts over.
 */
export class CircuitBreaker {
  private failures = 0;
  private pausedUntil = 0;
  private readonly now: () => number;

  constructor(private readonly options: CircuitBreakerOptions) {
    this.now = options.now ?? Date.now;
  }

  /** Asks to make one call. During a trial after a pause, others are told no. */
  allows(): boolean {
    const now = this.now();
    if (now < this.pausedUntil) return false;
    if (this.failures >= this.options.threshold) this.pausedUntil = now + this.options.pauseMs;
    return true;
  }

  succeeded(): void {
    this.failures = 0;
    this.pausedUntil = 0;
  }

  failed(pauseMs?: number): void {
    this.failures += 1;
    if (pauseMs !== undefined) this.pausedUntil = this.now() + pauseMs;
    else if (this.failures >= this.options.threshold) {
      this.pausedUntil = this.now() + this.options.pauseMs;
    }
  }
}
