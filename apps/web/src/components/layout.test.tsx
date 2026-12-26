import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../app.js';
import { SessionStore } from '../auth/session-store.js';
import { MatchStore } from '../match/match-store.js';

/** Never started, so it makes no requests. */
const idle = { match: new MatchStore('demo'), session: new SessionStore() };

beforeEach(() => {
  window.history.pushState(null, '', '/');
  window.scrollTo = vi.fn();
  document.documentElement.dataset.theme = 'light';
});

describe('app frame', () => {
  it('marks the current page and moves the focus to a new one', async () => {
    render(<App {...idle} />);
    const scorecard = screen.getByRole('link', { name: 'Scorecard' });
    expect(screen.getByRole('link', { name: 'Live' }).getAttribute('aria-current')).toBe('page');

    await userEvent.click(scorecard);

    expect(scorecard.getAttribute('aria-current')).toBe('page');
    expect(document.activeElement).toBe(screen.getByRole('main'));
  });

  it('remembers the chosen theme', async () => {
    render(<App {...idle} />);
    await userEvent.click(screen.getByRole('button', { name: 'Use dark theme' }));

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem('krikbuzz.theme')).toBe('dark');
    expect(screen.getByRole('button', { name: 'Use light theme' })).toBeDefined();
  });

  it('explains an unknown address', () => {
    window.history.pushState(null, '', '/nope');
    render(<App {...idle} />);

    expect(screen.getByRole('heading', { name: 'This page does not exist' })).toBeDefined();
  });
});
