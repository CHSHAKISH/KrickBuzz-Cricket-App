import { AppError } from './errors.js';

export class RateLimitError extends AppError {
  constructor(readonly retryAfterSeconds: number) {
    super(
      'rate_limited',
      'RATE_LIMITED',
      `Too many requests. Try again in ${retryAfterSeconds} s.`,
    );
  }
}

export interface RateLimiterOptions {
  limit: number;
  windowMs: number;
  /** Caps memory, so inventing endless keys cannot exhaust the server. */
  maxKeys?: number;
  now?: () => number;
}

/**
 * Allows `limit` actions in any period of `windowMs`. Remembering exact times
 * avoids the flaw of fixed windows, where a burst across the boundary gets double.
 * Counts live in this process only.
 */
export class RateLimiter {
  private readonly history = new Map<string, number[]>();
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly maxKeys: number;
  private readonly now: () => number;

  constructor({ limit, windowMs, maxKeys = 10_000, now = Date.now }: RateLimiterOptions) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.maxKeys = maxKeys;
    this.now = now;
  }

  /** Records one action, or throws RateLimitError. Refused attempts do not extend the wait. */
  take(key: string): void {
    const now = this.now();
    const recent = this.recent(key, now);
    const oldest = recent[0];
    if (oldest !== undefined && recent.length >= this.limit) {
      throw new RateLimitError(Math.ceil((oldest + this.windowMs - now) / 1000));
    }
    // Deleting first moves the key to the end, so the least active keys are at the front.
    this.history.delete(key);
    if (this.history.size >= this.maxKeys) this.makeRoom(now);
    this.history.set(key, [...recent, now]);
  }

  /** Gives back the latest action, for example when a login turned out to be correct. */
  refund(key: string): void {
    const times = this.history.get(key);
    times?.pop();
    if (times?.length === 0) this.history.delete(key);
  }

  private recent(key: string, now: number): number[] {
    return (this.history.get(key) ?? []).filter((time) => time > now - this.windowMs);
  }

  private makeRoom(now: number): void {
    for (const key of this.history.keys()) {
      if (this.recent(key, now).length === 0) this.history.delete(key);
    }
    for (const key of this.history.keys()) {
      if (this.history.size < this.maxKeys) break;
      this.history.delete(key);
    }
  }
}
