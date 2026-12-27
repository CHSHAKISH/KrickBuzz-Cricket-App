import type { ChatMessage, Summary } from '@krikbuzz/shared';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeMatch } from '../../test/fake-match.js';
import { fakeStore } from '../../test/fake-store.js';
import { App } from '../app.js';
import { SessionStore } from '../auth/session-store.js';
import { fromCurrentRun } from '../match/match-state.js';

const asha = {
  token: 'token-1',
  user: { id: 'u1', email: 'asha@example.com', name: 'Asha', role: 'fan' },
};
const message = (id: number, text: string, user = { id: 'u2', name: 'Ravi' }): ChatMessage => ({
  type: 'chat',
  matchId: 'demo',
  id,
  user,
  text,
  at: '2026-12-27T12:00:00.000Z',
});
const story = (change: Partial<Summary> = {}): Summary => ({
  type: 'summary',
  matchId: 'demo',
  run: 1,
  innings: 1,
  battingTeam: { id: 'comets', name: 'Coastal Comets', shortName: 'CC' },
  text: 'Coastal Comets made 165/7 in 20 overs.',
  highlights: [1, 2, 3].map((n) => ({ title: `Title ${n}`, detail: `Detail ${n}` })),
  byAi: false,
  ...change,
});

let match: ReturnType<typeof fakeStore>;
let history: ChatMessage[];
let stories: Summary[];
let reply: () => Response;
let posts: { path: string; body: unknown; token: string | null }[];
let reads: number;

async function open(path: string, loggedIn = true) {
  window.history.pushState(null, '', path);
  if (loggedIn) localStorage.setItem('krikbuzz.session', JSON.stringify(asha));
  render(<App match={match.store} session={new SessionStore()} />);
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}
const texts = () =>
  within(screen.getByRole('list', { name: /newest first/ }))
    .getAllByRole('listitem')
    .map(({ lastElementChild }) => lastElementChild?.textContent);
const problem = (status: number, code: string, text: string) => () =>
  Response.json({ error: { code, message: text } }, { status });

beforeEach(() => {
  window.scrollTo = vi.fn();
  [history, stories, posts, reads] = [[], [], [], 0];
  reply = problem(500, 'NOT_SET', 'The test did not set a reply.');
  vi.stubGlobal('fetch', (path: string, init: RequestInit) => {
    if (init.method === 'POST') {
      const token = new Headers(init.headers).get('Authorization');
      posts.push({ path, body: JSON.parse(init.body as string), token });
      return Promise.resolve(reply());
    }
    if (path.endsWith('/chat')) {
      reads += 1;
      return Promise.resolve(Response.json({ messages: history }));
    }
    if (path.endsWith('/summaries')) return Promise.resolve(Response.json({ summaries: stories }));
    return Promise.resolve(Response.json({ predictions: [], standing: null }));
  });
  match = fakeStore();
  const server = new FakeMatch();
  server.bowlMany(2);
  match.set({ match: fromCurrentRun(server.current(), null), connection: 'live' });
});
afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('fan chat', () => {
  it('shows old and live messages, newest first and each one once', async () => {
    history = [message(1, 'first'), message(2, 'second')];
    await open('/chat');
    expect(texts()).toEqual(['second', 'first']);

    match.receive(message(3, 'third'));
    match.receive(message(3, 'third'));
    expect(texts()).toEqual(['third', 'second', 'first']);
  });

  it('sends a message, clears the box and marks it as mine', async () => {
    await open('/chat');
    expect(screen.getByText(/No messages yet/)).toBeDefined();
    const mine = message(5, 'What a six!', { id: 'u1', name: 'Asha' });
    reply = () => Response.json({ message: mine }, { status: 201 });

    const box = screen.getByRole<HTMLInputElement>('textbox', { name: 'Your message' });
    await userEvent.type(box, '  What a six! {Enter}');
    expect(posts).toEqual([
      { path: '/api/matches/demo/chat', body: { text: 'What a six!' }, token: 'Bearer token-1' },
    ]);
    expect(texts()).toEqual(['What a six!']);
    expect(screen.getByText('Asha (you)')).toBeDefined();
    expect(box.value).toBe('');

    // The same message then arrives from the server as well.
    match.receive(mine);
    expect(texts()).toEqual(['What a six!']);
  });

  it('keeps what is typed while a message is still being sent', async () => {
    await open('/chat');
    const mine = message(5, 'one', { id: 'u1', name: 'Asha' });
    let finish: (response: Response) => void = () => undefined;
    const pending = new Promise<Response>((resolve) => {
      finish = resolve;
    });
    vi.stubGlobal('fetch', () => pending);
    const box = screen.getByRole<HTMLInputElement>('textbox', { name: 'Your message' });
    await userEvent.type(box, 'one{Enter}');
    await userEvent.clear(box);
    await userEvent.type(box, 'two');
    finish(Response.json({ message: mine }, { status: 201 }));
    expect(await screen.findByText('Asha (you)')).toBeDefined();
    expect(box.value).toBe('two');
  });

  it('explains a blocked message and keeps the text', async () => {
    await open('/chat');
    reply = problem(422, 'MESSAGE_BLOCKED', 'Your message was not sent.');
    const box = screen.getByRole<HTMLInputElement>('textbox', { name: 'Your message' });
    await userEvent.type(box, 'something bad{Enter}');
    expect(screen.getByRole('alert').textContent).toBe('Your message was not sent.');
    expect(box.value).toBe('something bad');

    reply = problem(429, 'RATE_LIMITED', 'Too many requests.');
    await userEvent.type(box, '{Enter}');
    expect(screen.getByRole('alert').textContent).toMatch(/^You are writing very fast/);
  });

  it('does not send an empty message', async () => {
    await open('/chat');
    await userEvent.type(screen.getByRole('textbox', { name: 'Your message' }), '   {Enter}');
    expect(posts).toEqual([]);
  });

  it('lets everybody read, but asks for a login to write', async () => {
    history = [message(1, 'hello')];
    await open('/chat', false);
    expect(texts()).toEqual(['hello']);
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.getByRole('link', { name: 'Log in to write' }).getAttribute('href')).toBe(
      '/login?next=/chat',
    );
  });

  it('loads missed messages after the connection was lost', async () => {
    history = [message(1, 'before')];
    await open('/chat');
    history = [message(1, 'before'), message(2, 'missed')];
    match.receive({ type: 'welcome', matchId: 'demo', lastSeq: 1, gap: false, serverTime: '' });
    expect(await screen.findByText('missed')).toBeDefined();
    expect(reads).toBe(2);
  });

  it('shows markup in a message as plain text', async () => {
    history = [message(1, '<img src=x onerror=alert(1)>')];
    await open('/chat');
    expect(texts()).toEqual(['<img src=x onerror=alert(1)>']);
    expect(document.querySelector('main img')).toBeNull();
  });
});

describe('ask the match', () => {
  it('shows the question with its answer, and needs no login', async () => {
    await open('/ask', false);
    reply = () => Response.json({ answer: 'Tideman, with 34 runs.', answered: true });
    await userEvent.type(
      screen.getByRole('textbox', { name: 'Your question' }),
      'Who leads?{Enter}',
    );
    expect(posts[0]).toMatchObject({
      path: '/api/matches/demo/ask',
      body: { question: 'Who leads?' },
    });
    expect(texts()).toEqual(['Tideman, with 34 runs.']);
    const spoken = screen.getAllByRole('status').map(({ textContent }) => textContent);
    expect(spoken).toContain('Tideman, with 34 runs.');
  });

  it('asks a suggested question with one tap', async () => {
    await open('/ask');
    reply = () => Response.json({ answer: '9.27 runs an over.', answered: true });
    await userEvent.click(screen.getByRole('button', { name: 'What is the run rate?' }));
    expect(posts[0]?.body).toEqual({ question: 'What is the run rate?' });
    expect(texts()).toEqual(['9.27 runs an over.']);
  });

  it('hears a question and reads the answer aloud', async () => {
    const recognition = Object.assign(new EventTarget(), { start: vi.fn(), abort: vi.fn() });
    const speak = vi.fn<(speech: { text: string }) => void>();
    vi.stubGlobal('SpeechRecognition', function () {
      return recognition;
    });
    vi.stubGlobal('SpeechSynthesisUtterance', function (text: string) {
      return Object.assign(new EventTarget(), { text });
    });
    vi.stubGlobal('speechSynthesis', { speak, cancel: vi.fn() });
    await open('/ask');
    reply = () => Response.json({ answer: 'MM, 34/4.', answered: true });
    await userEvent.click(screen.getByRole('button', { name: 'Ask by voice' }));
    const results = [[{ transcript: 'what is the score' }]];
    await act(async () => {
      recognition.dispatchEvent(Object.assign(new Event('result'), { results }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(posts[0]?.body).toEqual({ question: 'what is the score' });
    expect(texts()).toEqual(['MM, 34/4.']);
    expect(speak.mock.lastCall?.[0].text).toBe('MM, 34 for 4.');
  });

  it('removes a question that could not be asked and says why', async () => {
    await open('/ask');
    // This browser cannot listen.
    expect(screen.queryByRole('button', { name: 'Ask by voice' })).toBeNull();
    reply = problem(429, 'RATE_LIMITED', 'Too many requests. Try again in 9 s.');
    await userEvent.click(screen.getByRole('button', { name: 'Who is winning?' }));
    expect(screen.getByText('Too many requests. Try again in 9 s.')).toBeDefined();
    expect(screen.queryByRole('list', { name: /newest first/ })).toBeNull();
  });
});

describe('innings stories', () => {
  it('shows the newest on the live page and replaces our words with the AI version', async () => {
    stories = [story()];
    await open('/');
    await userEvent.click(screen.getByText('Story of the Coastal Comets innings'));
    expect(screen.getByText('Title 1')).toBeDefined();
    expect(screen.queryByText(/Headlines by AI/)).toBeNull();

    match.receive(story({ text: 'A wild start.', byAi: true }));
    expect(screen.getByText('A wild start.')).toBeDefined();
    expect(screen.getByText(/Headlines by AI/)).toBeDefined();

    // Our own version can arrive late, from another server.
    match.receive(story());
    expect(screen.getByText('A wild start.')).toBeDefined();
  });

  it('lists the finished innings on the scorecard page, newest first', async () => {
    const falcons = { id: 'falcons', name: 'Desert Falcons', shortName: 'DF' };
    stories = [story({ innings: 2, battingTeam: falcons }), story()];
    await open('/scorecard');
    const region = screen.getByRole('region', { name: 'Finished innings' });
    const titles = within(region)
      .getAllByRole('heading', { level: 3 })
      .map(({ textContent }) => textContent);
    expect(titles).toEqual(['Desert Falcons innings', 'Coastal Comets innings']);
  });

  it('shows nothing before an innings has finished', async () => {
    await open('/');
    expect(screen.queryByText(/^Story of/)).toBeNull();
  });
});
