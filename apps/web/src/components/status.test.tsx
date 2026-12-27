import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ConnectionBanner } from './status.js';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it('says that a saved match is not live, and when it is from', () => {
  const savedAt = new Date(2026, 11, 27, 18, 30).getTime();
  render(<ConnectionBanner status="offline" savedAt={savedAt} />);
  act(() => {
    vi.advanceTimersByTime(1_500);
  });

  expect(screen.getByRole('status').textContent).toMatch(/No connection\. .* saw it on .*2026.*30/);
});
