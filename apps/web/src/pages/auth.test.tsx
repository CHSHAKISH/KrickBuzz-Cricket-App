import type { AuthResponse } from '@krikbuzz/shared';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../app.js';
import { nextPage } from '../auth/next-page.js';
import { SessionStore } from '../auth/session-store.js';
import { MatchStore } from '../match/match-store.js';

const asha: AuthResponse = {
  token: 'token-1',
  user: { id: 'u1', email: 'asha@example.com', name: 'Asha', role: 'fan' },
};
const failure = (status: number, code: string, message: string) =>
  Response.json({ error: { code, message } }, { status });

const server = vi.fn<(path: string, init: RequestInit) => Promise<Response>>();

function open(path: string): SessionStore {
  window.history.pushState(null, '', path);
  const session = new SessionStore();
  session.start();
  render(<App match={new MatchStore('demo')} session={session} />);
  return session;
}
const type = (label: string, text: string) => userEvent.type(screen.getByLabelText(label), text);
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  server.mockReset();
  vi.stubGlobal('fetch', server);
  window.scrollTo = vi.fn();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('sign up and log in', () => {
  it.each([
    ['Demo fan', 'demo.fan@krikbuzz.live'],
    ['Demo admin', 'judge@krikbuzz.live'],
  ])('fills in the %s account, ready to log in', async (label, email) => {
    server.mockResolvedValueOnce(Response.json(asha));
    open('/login');
    await press(label);
    expect(server).not.toHaveBeenCalled();
    await press('Log in');

    const [path, init] = server.mock.calls[0] ?? [];
    expect(path).toBe('/api/auth/login');
    expect(JSON.parse(init?.body as string)).toMatchObject({ email });
  });

  it('creates an account, remembers it and returns to the right page', async () => {
    server.mockResolvedValueOnce(Response.json(asha, { status: 201 }));
    open('/signup?next=/scorecard');
    await type('Name', 'Asha');
    await type('Email', 'asha@example.com');
    await type('Password', 'cover-drive-4');
    await press('Create account');

    const [path, init] = server.mock.calls[0] ?? [];
    expect(path).toBe('/api/auth/signup');
    expect(JSON.parse(init?.body as string)).toEqual({
      name: 'Asha',
      email: 'asha@example.com',
      password: 'cover-drive-4',
    });
    expect(await screen.findByRole('button', { name: 'Log out Asha' })).toBeDefined();
    expect(window.location.pathname).toBe('/scorecard');
    expect(new SessionStore().getSnapshot()).toEqual(asha);
  });

  it('explains what to correct, without asking the server', async () => {
    open('/signup');
    await type('Email', 'asha');
    await type('Password', 'short');
    await press('Create account');

    const name = screen.getByLabelText('Name');
    expect(document.activeElement).toBe(name);
    expect(name.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Enter your name.')).toBeDefined();
    expect(screen.getByText(/Enter an email address/)).toBeDefined();
    expect(screen.getByText('Use at least 8 characters.')).toBeDefined();
    expect(server).not.toHaveBeenCalled();
  });

  it('shows why a login failed and lets the fan try again', async () => {
    server.mockResolvedValueOnce(
      failure(401, 'INVALID_CREDENTIALS', 'The email or password is wrong.'),
    );
    open('/login');
    await type('Email', 'asha@example.com');
    await type('Password', 'wrong');
    await press('Log in');

    expect((await screen.findByRole('alert')).textContent).toBe('The email or password is wrong.');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Log in' }).disabled).toBe(false);
    expect(screen.getByLabelText<HTMLInputElement>('Email').value).toBe('asha@example.com');
  });

  it('can show the password', async () => {
    open('/login');
    await press('Show password');

    expect(screen.getByLabelText<HTMLInputElement>('Password').type).toBe('text');
  });
});

describe('a saved login', () => {
  beforeEach(() => {
    localStorage.setItem('krikbuzz.session', JSON.stringify(asha));
  });

  it('ends when the server no longer accepts it', async () => {
    server.mockResolvedValueOnce(failure(401, 'INVALID_TOKEN', 'Please log in again.'));
    open('/');

    expect(await screen.findByRole('link', { name: 'Log in' })).toBeDefined();
    expect(localStorage.getItem('krikbuzz.session')).toBeNull();
  });

  it('survives a lost network', async () => {
    server.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const session = open('/');
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));

    expect(session.getSnapshot()).toEqual(asha);
  });

  it('can be ended by logging out', async () => {
    server.mockResolvedValueOnce(Response.json({ user: asha.user }));
    open('/');
    await press('Log out Asha');

    expect(localStorage.getItem('krikbuzz.session')).toBeNull();
    expect(screen.getByRole('link', { name: 'Log in' })).toBeDefined();
  });
});

describe('nextPage', () => {
  it.each([
    ['', '/'],
    ['next=/scorecard', '/scorecard'],
    ['next=https://evil.example/x', '/'],
    ['next=//evil.example/x', '/'],
    ['next=/%5Cevil.example', '/'],
    ['next=javascript:alert(1)', '/'],
  ])('turns "%s" into %s', (search, expected) => {
    expect(nextPage(search, 'https://krikbuzz.example')).toBe(expected);
  });
});
