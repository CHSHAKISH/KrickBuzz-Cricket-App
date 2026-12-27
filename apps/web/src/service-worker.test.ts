import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CODE from '../service-worker.js?raw';

const SITE = 'https://krikbuzz.test';

type Listener = (event: object) => void;
type Work = Promise<unknown>;
interface Reply {
  ok: boolean;
  from: string;
}

let listeners: Map<string, Listener>;
let stores: Map<string, Map<string, Reply>>;
let network: () => Promise<Reply>;
let cacheModes: Record<string, string>;
let shown: object[];
let windows: { focus: () => Promise<void> }[];
let opened: string[];

/** A small copy of what browsers give a service worker. */
beforeEach(() => {
  listeners = new Map();
  stores = new Map([['krikbuzz-old', new Map([['/old.js', { ok: true, from: 'phone' }]])]]);
  stores.set('another-app', new Map());
  network = () => Promise.resolve({ ok: true, from: 'network' });
  const pathOf = (request: string | { url: string }) =>
    new URL(typeof request === 'string' ? request : request.url, SITE).pathname;
  cacheModes = {};
  shown = [];
  windows = [];
  opened = [];
  runInNewContext(CODE, {
    VERSION: 'new',
    FILES: ['/', '/assets/app.js'],
    URL,
    setTimeout: (run: () => void, wait: number) => setTimeout(run, wait),
    Request: class {
      constructor(
        readonly url: string,
        options: { cache: string },
      ) {
        cacheModes[url] = options.cache;
      }
    },
    fetch: () => network(),
    self: {
      location: { origin: SITE },
      clients: {
        claim: () => Promise.resolve(),
        matchAll: () => Promise.resolve(windows),
        openWindow: (path: string) => Promise.resolve(opened.push(path)),
      },
      registration: {
        showNotification: (title: string, options: object) =>
          Promise.resolve(shown.push({ title, ...options })),
      },
      skipWaiting: () => Promise.resolve(),
      addEventListener: (type: string, listener: Listener) => listeners.set(type, listener),
    },
    caches: {
      keys: () => Promise.resolve([...stores.keys()]),
      delete: (name: string) => Promise.resolve(stores.delete(name)),
      open: (name: string) => {
        const store = new Map<string, Reply>();
        stores.set(name, store);
        const addAll = (requests: { url: string }[]) => {
          for (const request of requests) store.set(pathOf(request), { ok: true, from: 'phone' });
          return Promise.resolve();
        };
        return Promise.resolve({ addAll });
      },
      match: (request: string | { url: string }) =>
        Promise.resolve([...stores.values()].map((s) => s.get(pathOf(request))).find(Boolean)),
    },
  });
});
afterEach(() => {
  vi.useRealTimers();
});

async function run(type: string, event: object = {}): Promise<void> {
  let work: Work | undefined;
  listeners.get(type)?.({ ...event, waitUntil: (promise: Work) => (work = promise) });
  await work;
}

/** What the page gets, or undefined when the browser handles the request itself. */
function ask(path: string, options: { mode?: string; method?: string } = {}) {
  let reply: Promise<Reply> | undefined;
  const request = { url: new URL(path, SITE).href, method: 'GET', mode: 'cors', ...options };
  listeners.get('fetch')?.({ request, respondWith: (r: Promise<Reply>) => (reply = r) });
  return reply;
}
const open = (path: string) => ask(path, { mode: 'navigate' });

describe('service worker', () => {
  beforeEach(async () => {
    await run('install');
    await run('activate');
  });

  it('keeps the new files and removes only its own old ones', () => {
    expect([...stores.keys()]).toEqual(['another-app', 'krikbuzz-new']);
  });

  it('does not download again what the page has just loaded', () => {
    expect(cacheModes).toEqual({ '/': 'reload', '/assets/app.js': 'default' });
  });

  it.each([
    ['/api/matches/demo/current', {}],
    ['/api/chat', { method: 'POST' }],
    ['https://elsewhere.test/app.js', {}],
  ])('leaves %s to the network', (path, options) => {
    expect(ask(path, options)).toBeUndefined();
  });

  it('gives built files from the phone', async () => {
    await expect(ask('/assets/app.js')).resolves.toMatchObject({ from: 'phone' });
    await expect(ask('/assets/newer.js')).resolves.toMatchObject({ from: 'network' });
  });

  it('opens the newest page when there is a network', async () => {
    await expect(open('/scorecard')).resolves.toMatchObject({ from: 'network' });
  });

  it.each([
    ['there is no network', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['the server is broken', () => Promise.resolve({ ok: false, from: 'network' })],
  ])('opens the saved page when %s', async (_name, answer) => {
    network = answer;
    await expect(open('/scorecard')).resolves.toMatchObject({ from: 'phone' });
  });

  it('does not wait long for a very slow network', async () => {
    vi.useFakeTimers();
    network = () => new Promise(() => undefined);
    const page = open('/');
    await vi.advanceTimersByTimeAsync(3_000);
    await expect(page).resolves.toMatchObject({ from: 'phone' });
  });
});

describe('wicket alerts in the service worker', () => {
  it('shows the wicket in place of the last one', async () => {
    const wicket = { title: 'Wicket! MM 120/5 (15.2)', body: 'A Bat is out, bowled.' };
    await run('push', { data: { json: () => wicket } });
    expect(shown).toEqual([expect.objectContaining({ ...wicket, tag: 'wicket', renotify: true })]);
  });

  it('goes to the open app after a tap, or opens it', async () => {
    const notification = { close: vi.fn() };
    await run('notificationclick', { notification });
    expect(opened).toEqual(['/']);

    const focus = vi.fn(() => Promise.resolve());
    windows = [{ focus }];
    await run('notificationclick', { notification });
    expect(focus).toHaveBeenCalledOnce();
    expect(opened).toHaveLength(1);
    expect(notification.close).toHaveBeenCalledTimes(2);
  });
});
