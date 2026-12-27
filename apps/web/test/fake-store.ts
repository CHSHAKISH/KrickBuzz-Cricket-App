import type { LiveMessage } from '@krikbuzz/shared';
import { act } from '@testing-library/react';
import { vi } from 'vitest';
import type { MatchSnapshot, MatchStore } from '../src/match/match-store.js';

/** A store whose content the test sets directly. */
export function fakeStore() {
  let snapshot: MatchSnapshot = {
    match: null,
    connection: 'connecting',
    error: null,
    overResult: null,
    savedAt: null,
  };
  const listeners = new Set<() => void>();
  const followers = new Set<(message: LiveMessage) => void>();
  const store = {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    follow: (follower: (message: LiveMessage) => void) => {
      followers.add(follower);
      return () => followers.delete(follower);
    },
    load: vi.fn(() => Promise.resolve()),
  };
  const set = (change: Partial<MatchSnapshot>) => {
    act(() => {
      snapshot = { ...snapshot, ...change };
      for (const listener of listeners) listener();
    });
  };
  /** A live message from the server. */
  const receive = (message: LiveMessage) => {
    act(() => {
      for (const follower of followers) follower(message);
    });
  };
  return { store: store as unknown as MatchStore, load: store.load, set, receive };
}
