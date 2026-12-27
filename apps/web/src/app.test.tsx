import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bowled, dot, FakeMatch, four, six } from '../test/fake-match.js';
import { App } from './app.js';
import { SessionStore } from './auth/session-store.js';
import { lastMoment } from './components/announcer.js';
import type { ConnectionStatus } from './match/live-connection.js';
import { fromCurrentRun } from './match/match-state.js';
import type { MatchSnapshot, MatchStore } from './match/match-store.js';

/** A store whose content the test sets directly. */
function fakeStore() {
  let snapshot: MatchSnapshot = {
    match: null,
    connection: 'connecting',
    error: null,
    overResult: null,
  };
  const listeners = new Set<() => void>();
  const store = {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    load: vi.fn(() => Promise.resolve()),
  };
  const set = (change: Partial<MatchSnapshot>) => {
    act(() => {
      snapshot = { ...snapshot, ...change };
      for (const listener of listeners) listener();
    });
  };
  return { store: store as unknown as MatchStore, load: store.load, set };
}

const state = (server: FakeMatch) => fromCurrentRun(server.current(), null);

beforeEach(() => {
  window.history.pushState(null, '', '/');
  window.scrollTo = vi.fn();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('match pages', () => {
  it('goes from loading to an error with a working retry, and then to the match', async () => {
    const { store, load, set } = fakeStore();
    render(<App match={store} session={new SessionStore()} />);
    expect(screen.getByText('Loading the match')).toBeDefined();

    set({ error: 'We could not reach the server.' });
    expect(screen.getByRole('alert').textContent).toContain('We could not reach the server.');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(load).toHaveBeenCalledOnce();

    const server = new FakeMatch();
    server.bowl(four);
    set({ error: null, match: state(server), connection: 'live' });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: /Reds/ })).toBeDefined();
  });

  it('shows the score, the chase and each ball', () => {
    const { store, set } = fakeStore();
    render(<App match={store} session={new SessionStore()} />);
    const server = new FakeMatch();
    server.bowlMany(120);
    server.bowl(six);
    server.bowl(dot);
    set({ match: state(server), connection: 'live' });

    expect(screen.getByText('6 for 0 after 0.2 overs')).toBeDefined();
    expect(screen.getByText('Need 115 from 118 balls')).toBeDefined();
    expect(document.title).toBe('BB 6/0 (0.2) · Krikbuzz Live');
    const [newest, before] = screen.getAllByText(/^(Six|No run)$/);
    expect([newest?.textContent, before?.textContent]).toEqual(['No run', 'Six']);
  });

  it('shows more overs on request', async () => {
    const { store, set } = fakeStore();
    render(<App match={store} session={new SessionStore()} />);
    const server = new FakeMatch();
    server.bowlMany(60);
    set({ match: state(server), connection: 'live' });
    expect(screen.getAllByRole('heading', { name: /^RR over/ })).toHaveLength(4);

    await userEvent.click(screen.getByRole('button', { name: 'Show earlier overs' }));

    expect(screen.getAllByRole('heading', { name: /^RR over/ })).toHaveLength(10);
    expect(screen.queryByRole('button', { name: 'Show earlier overs' })).toBeNull();
  });

  it('explains an empty match', () => {
    const { store, set } = fakeStore();
    render(<App match={store} session={new SessionStore()} />);
    set({ match: state(new FakeMatch()), connection: 'live' });

    expect(screen.getByRole('heading', { name: 'The match is about to start' })).toBeDefined();
  });

  it('keeps the score on screen while offline, without flashing for a short drop', () => {
    vi.useFakeTimers();
    const { store, set } = fakeStore();
    render(<App match={store} session={new SessionStore()} />);
    const server = new FakeMatch();
    server.bowl(four);
    const status = (connection: ConnectionStatus) => {
      set({ connection });
    };
    const wait = (ms: number) => {
      act(() => {
        vi.advanceTimersByTime(ms);
      });
    };
    set({ match: state(server), connection: 'live' });

    status('reconnecting');
    wait(1_000);
    status('live');
    wait(5_000);
    expect(screen.queryByText(/Reconnecting/)).toBeNull();

    status('offline');
    wait(1_600);
    expect(screen.getByText(/You are offline/)).toBeDefined();
    expect(screen.getByText('4 for 0 after 0.1 overs')).toBeDefined();

    status('live');
    expect(screen.queryByText(/You are offline/)).toBeNull();
  });
});

describe('screen-reader announcements', () => {
  it('speaks of wickets and overs, not of every ball', () => {
    const server = new FakeMatch();
    server.bowl(four);
    expect(lastMoment(state(server))).toBe('');

    server.bowl(bowled);
    const wicket = 'Wicket. Player11 to Player1. Player1 is out, bowled. 4 for 1.';
    expect(lastMoment(state(server))).toBe(wicket);
    server.bowl(dot);
    expect(lastMoment(state(server))).toBe(wicket);

    server.bowlMany(3, dot);
    expect(lastMoment(state(server))).toBe('End of over 1. 4 for 1.');
  });
});
