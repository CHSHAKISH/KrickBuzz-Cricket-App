import { RateLimiter } from '../src/application/rate-limiter.js';
import type { AuthLimits } from '../src/interfaces/http/auth.js';

export function testLimits({ perAddress = 1_000, failedLogins = 1_000 } = {}): AuthLimits {
  return {
    perAddress: new RateLimiter({ limit: perAddress, windowMs: 60_000 }),
    failedLogins: new RateLimiter({ limit: failedLogins, windowMs: 60_000 }),
  };
}
