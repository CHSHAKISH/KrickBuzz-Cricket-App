import type { AuthResponse, LeaderboardEntry, Prediction } from '@krikbuzz/shared';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeMatch } from '../../test/fake-match.js';
import { App } from '../app.js';
import { SessionStore } from '../auth/session-store.js';
import { fromCurrentRun } from '../match/match-state.js';
import type { MatchSnapshot, MatchStore } from '../match/match-store.js';
import { resultText } from './predict.js';

const asha: AuthResponse = {
  token: 'token-1',
  user: { id: 'u1', email: 'asha@example.com', name: 'Asha', role: 'fan' },
};
const entry = (change: Partial<LeaderboardEntry> = {}): LeaderboardEntry => ({
  rank: 1,
  userId: 'u1',
  name: 'Asha',
  points: 0,
  scored: 0,
  correct: 0,
  ...change,
});
const guess = (change: Partial<Prediction> = {}): Prediction => ({
  run: 1,
  innings: 1,
  over: 2,
  bucket: '6-10',
  status: 'open',
  runs: null,
  points: null,
  ...change,
});

/** What the server has saved; tests change it. */
let saved: { predictions: Prediction[]; standing: LeaderboardEntry | null };
let board: LeaderboardEntry[];
let refusal: Response | null;
let posts: unknown[];
let reads: number;

let server: FakeMatch;
let snapshot: MatchSnapshot;
let listeners: Set<() => void>;
const update = (change: Partial<MatchSnapshot> = {}) => {
  act(() => {
    snapshot = { ...snapshot, match: fromCurrentRun(server.current(), null), ...change };
    for (const listener of listeners) listener();
  });
};

async function open(path: string, session: AuthResponse | null = asha) {
  window.history.pushState(null, '', path);
  if (session) localStorage.setItem('krikbuzz.session', JSON.stringify(session));
  const store = {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    follow: () => () => undefined,
  };
  render(<App match={store as unknown as MatchStore} session={new SessionStore()} />);
  await act(async () => {
    await Promise.resolve();
  });
}
const bucket = (name: string) => screen.getByRole('button', { name: `${name} runs` });

beforeEach(() => {
  window.scrollTo = vi.fn();
  [saved, board, refusal, posts, reads] = [{ predictions: [], standing: null }, [], null, [], 0];
  vi.stubGlobal('fetch', (path: string, init: RequestInit) => {
    if (path.includes('/leaderboard')) {
      const scope = new URL(path, 'http://x').searchParams.get('scope');
      return Promise.resolve(Response.json({ matchId: 'demo', scope, leaderboard: board }));
    }
    if (path.includes('/summaries')) return Promise.resolve(Response.json({ summaries: [] }));
    if (init.method !== 'POST') {
      reads += 1;
      return Promise.resolve(Response.json(saved));
    }
    posts.push(JSON.parse(init.body as string));
    if (refusal) return Promise.resolve(refusal);
    const prediction = guess(JSON.parse(init.body as string) as Partial<Prediction>);
    saved = { predictions: [prediction, ...saved.predictions], standing: entry() };
    return Promise.resolve(Response.json({ prediction }, { status: 201 }));
  });
  listeners = new Set();
  server = new FakeMatch();
  server.bowlMany(2);
  const match = fromCurrentRun(server.current(), null);
  snapshot = { match, connection: 'live', error: null, overResult: null, savedAt: null };
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('predicting the next over', () => {
  it('asks a visitor to log in, and brings them back', async () => {
    await open('/', null);

    const link = screen.getByRole('link', { name: 'Log in to predict' });
    expect(link.getAttribute('href')).toBe('/login?next=/');
    expect(screen.queryByRole('button', { name: /runs/ })).toBeNull();
    expect(reads).toBe(0);
  });

  it('sends one guess for the right over and then locks the choice', async () => {
    await open('/');
    expect(screen.getByRole('heading', { name: 'Predict RR over 2' })).toBeDefined();
    expect(screen.getByText('Open for 4 more balls')).toBeDefined();

    await userEvent.click(bucket('6-10'));
    await userEvent.click(bucket('11+'));

    expect(posts).toEqual([{ run: 1, innings: 1, over: 2, bucket: '6-10' }]);
    expect(bucket('6-10').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText(/Your guess is in/)).toBeDefined();
    expect(document.activeElement).toBe(bucket('11+'));
  });

  it('says why a guess was refused, and forgets it when the next over comes', async () => {
    refusal = Response.json(
      { error: { code: 'OVER_LOCKED', message: 'This over has already started.' } },
      { status: 409 },
    );
    await open('/');
    await userEvent.click(bucket('0-5'));
    expect(screen.getByRole('alert').textContent).toBe('This over has already started.');
    expect(bucket('0-5').getAttribute('aria-pressed')).toBe('false');

    server.bowlMany(5);
    update();
    expect(screen.getByRole('heading', { name: 'Predict RR over 3' })).toBeDefined();
    expect(screen.getByRole('alert').textContent).toBe('');
  });

  it('logs out when the server no longer accepts the login', async () => {
    refusal = Response.json({ error: { code: 'LOGIN_REQUIRED', message: 'x' } }, { status: 401 });
    await open('/');
    await userEvent.click(bucket('0-5'));

    expect(await screen.findByRole('link', { name: 'Log in to predict' })).toBeDefined();
  });

  it('shows the result once the over is finished, asking the server only then', async () => {
    saved = { predictions: [guess({ over: 1 })], standing: entry() };
    await open('/');
    expect(await screen.findByText('Over 1 now: you said 6-10.')).toBeDefined();
    vi.useFakeTimers();
    server.bowlMany(3);
    update();
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(reads).toBe(1);

    saved = {
      predictions: [guess({ over: 1, status: 'scored', runs: 6, points: 10 })],
      standing: entry({ points: 10, scored: 1, correct: 1 }),
    };
    server.bowl();
    update();
    await act(() => vi.advanceTimersByTimeAsync(2_500));

    expect(reads).toBe(2);
    expect(screen.getByText('Over 1 had 6 runs. You said 6-10: +10 points.')).toBeDefined();
    expect(screen.getByRole('link', { name: '10 points, rank 1' })).toBeDefined();
  });

  it('words every kind of result', () => {
    expect(resultText(guess({ status: 'scored', runs: 1, points: 3 }))).toBe(
      'Over 2 had 1 run. You said 6-10: +3 points.',
    );
    expect(resultText(guess({ status: 'scored', bucket: '0-5', runs: 14, points: 0 }))).toBe(
      'Over 2 had 14 runs. You said 0-5: no points.',
    );
    expect(resultText(guess({ status: 'void' }))).toContain('was not bowled');
  });
});

describe('leaderboard page', () => {
  it('invites the first fan when it is empty', async () => {
    await open('/leaderboard', null);

    expect(await screen.findByText(/Nobody has made a prediction yet/)).toBeDefined();
  });

  it('marks you, adds you below if you are not among the best, and updates live', async () => {
    board = [entry({ userId: 'u9', name: 'Ravi', points: 40, scored: 5, correct: 3 })];
    saved = { predictions: [], standing: entry({ rank: 73, points: 3, scored: 1 }) };
    await open('/leaderboard');
    expect(await screen.findByRole('row', { name: '73 Asha (you) 0 of 1 3' })).toBeDefined();
    expect(screen.getByRole('row', { name: '1 Ravi 3 of 5 40' })).toBeDefined();

    board = [entry({ userId: 'u9', name: 'Ravi', points: 50, scored: 6, correct: 4 })];
    update({
      overResult: {
        type: 'leaderboard',
        matchId: 'demo',
        run: 1,
        innings: 1,
        over: 1,
        runs: 6,
        bucket: '6-10',
        leaderboard: board,
      },
    });
    expect(await screen.findByRole('row', { name: '1 Ravi 4 of 6 50' })).toBeDefined();
  });
});
