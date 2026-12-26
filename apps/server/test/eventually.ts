import { vi } from 'vitest';

/**
 * Waits until a check passes. It returns as soon as it does, so the generous
 * limit costs nothing normally and only matters on a very busy machine.
 */
export function eventually(check: () => void): Promise<void> {
  return vi.waitFor(check, { timeout: 10_000, interval: 20 });
}
