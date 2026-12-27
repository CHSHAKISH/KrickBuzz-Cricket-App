import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bowled, dot, FakeMatch } from '../../test/fake-match.js';
import { MatchStore } from './match-store.js';

/** Stands in for the network. Tests decide what arrives and when the line drops. */
class FakeSocket extends EventTarget {
  static readonly OPEN = 1;
  static all: FakeSocket[] = [];
  static get last(): FakeSocket {
    const socket = FakeSocket.all.at(-1);
    if (!socket) throw new Error('Nothing has connected yet.');
    return socket;
  }

  readyState = FakeSocket.OPEN;

  constructor(readonly url: string) {
    super();
    FakeSocket.all.push(this);
  }

  get since(): string | null {
    return new URL(this.url).searchParams.get('since');
  }

  send(message: object): void {
    this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) }));
  }

  close(): void {
    this.readyState = 3;
    this.dispatchEvent(new Event('close'));
  }
}

let server: FakeMatch;
let store: MatchStore;
let downloads: number;
let serverUp: boolean;

const seqs = () => store.getSnapshot().match?.balls.map(({ seq }) => seq);
const expectEverything = () => {
  const { match } = store.getSnapshot();
  expect(match?.balls).toEqual(server.current().balls);
  expect(match?.innings).toEqual(server.innings);
};
const settle = () => vi.advanceTimersByTimeAsync(0);
/** What the real hub does on connecting: a welcome, then every missed ball. */
function answer(socket = FakeSocket.last, gap = false): void {
  socket.send({ type: 'welcome', matchId: 'demo', lastSeq: server.seq, gap, serverTime: '' });
  const since = Number(socket.since ?? server.seq);
  for (const ball of server.all) if (ball.seq > since) socket.send(ball);
}

beforeEach(async () => {
  localStorage.clear();
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', FakeSocket);
  FakeSocket.all = [];
  downloads = 0;
  serverUp = true;
  server = new FakeMatch();
  vi.stubGlobal('fetch', () => {
    downloads += 1;
    return serverUp
      ? Promise.resolve(Response.json(server.current()))
      : Promise.reject(new TypeError('Failed to fetch'));
  });
  server.bowlMany(5);
  store = new MatchStore('demo');
  store.start();
  await settle();
});

afterEach(() => {
  store.stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('MatchStore', () => {
  it('loads the run once, then follows it live from the last ball', () => {
    expect(FakeSocket.last.since).toBe('5');
    answer();
    FakeSocket.last.send(server.bowl());
    FakeSocket.last.send(server.bowl(bowled));

    expectEverything();
    expect(store.getSnapshot().connection).toBe('live');
    expect(downloads).toBe(1);
  });

  it('gets every missed ball after the network drops, in order and only once', async () => {
    answer();
    FakeSocket.last.close();
    expect(store.getSnapshot().connection).toBe('reconnecting');
    server.bowlMany(4);
    await vi.advanceTimersByTimeAsync(1_000);

    expect(FakeSocket.all).toHaveLength(2);
    expect(FakeSocket.last.since).toBe('5');
    answer();
    FakeSocket.last.send(server.all[6] ?? {});

    expect(seqs()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expectEverything();
    expect(downloads).toBe(1);
  });

  it('notices a dead line that never closed', async () => {
    answer();
    server.bowlMany(3);
    await vi.advanceTimersByTimeAsync(9_500);

    expect(FakeSocket.all).toHaveLength(2);
    answer();
    expectEverything();
  });

  it('waits longer after each failure, but not for ever', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(1);
    const waits: number[] = [];
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const count = FakeSocket.all.length;
      FakeSocket.last.close();
      const start = Date.now();
      while (FakeSocket.all.length === count) await vi.advanceTimersByTimeAsync(100);
      waits.push(Date.now() - start);
    }
    vi.restoreAllMocks();

    expect(waits).toEqual([1_000, 2_000, 4_000, 8_000, 15_000, 15_000]);
  });

  it('loads the match again when a ball is missing', async () => {
    answer();
    server.bowl();
    FakeSocket.last.send(server.bowl());
    await settle();

    expect(downloads).toBe(2);
    expectEverything();
  });

  it('loads the match again when the server no longer has the balls we need', async () => {
    server.bowlMany(3);
    answer(FakeSocket.last, true);
    await settle();

    expect(downloads).toBe(2);
    expectEverything();
  });

  it('moves on to the next run and says how the last one ended', async () => {
    answer();
    for (const ball of server.bowlMany(115)) FakeSocket.last.send(ball);
    for (const ball of server.bowlMany(10, bowled)) FakeSocket.last.send(ball);
    FakeSocket.last.send(server.bowl(dot));
    FakeSocket.last.send(server.bowl(dot));
    await settle();

    expect(store.getSnapshot().match).toMatchObject({
      run: 2,
      previousResult: 'Reds won by 120 runs',
    });
    expectEverything();
  });

  it('downloads the run instead of replaying it after a long time away', async () => {
    answer();
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    for (let second = 0; second < 58; second += 2) {
      await vi.advanceTimersByTimeAsync(2_000);
      FakeSocket.last.send(server.bowl());
    }
    await vi.advanceTimersByTimeAsync(5_000);
    expect(store.getSnapshot().connection).toBe('paused');
    server.bowlMany(60);
    await vi.advanceTimersByTimeAsync(180_000);
    expect(FakeSocket.all).toHaveLength(1);

    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    vi.restoreAllMocks();

    expect(FakeSocket.last.since).toBeNull();
    expect(downloads).toBe(2);
    expectEverything();
  });

  it('puts a better line in the right ball, and ignores one for a ball it does not have', () => {
    answer();
    FakeSocket.last.send({ type: 'commentary', matchId: 'demo', seq: 3, text: 'What a moment!' });
    FakeSocket.last.send({ type: 'commentary', matchId: 'demo', seq: 99, text: 'Nowhere.' });

    const lines = store.getSnapshot().match?.balls.map(({ commentary }) => commentary);
    expect(lines).toEqual([
      'Line for ball 1.',
      'Line for ball 2.',
      'What a moment!',
      'Line for ball 4.',
      'Line for ball 5.',
    ]);
  });

  it('ignores messages it does not know or cannot read', () => {
    answer();
    FakeSocket.last.send({ type: 'something-new' });
    FakeSocket.last.dispatchEvent(new MessageEvent('message', { data: '{broken' }));

    expectEverything();
  });
});

describe('MatchStore while the server is down', () => {
  it('explains a failed first load and recovers by itself', async () => {
    store.stop();
    serverUp = false;
    store = new MatchStore('demo');
    store.start();
    await settle();
    expect(store.getSnapshot()).toMatchObject({
      match: null,
      error: expect.stringContaining('could not reach') as string,
    });

    serverUp = true;
    await vi.advanceTimersByTimeAsync(3_000);

    expect(store.getSnapshot().error).toBeNull();
    expectEverything();
  });

  it('keeps showing the last score when a later load fails', async () => {
    answer();
    serverUp = false;
    server.bowl();
    FakeSocket.last.send(server.bowl());
    await settle();
    expect(store.getSnapshot()).toMatchObject({ error: null, match: { lastSeq: 5 } });

    serverUp = true;
    await vi.advanceTimersByTimeAsync(3_000);
    expectEverything();
  });
});

describe('MatchStore without a network', () => {
  const openAgain = async () => {
    store.stop();
    store = new MatchStore('demo');
    store.start();
    await settle();
  };
  /** Leaving the page saves the match. */
  const leave = () => window.dispatchEvent(new Event('pagehide'));

  it('opens with the match as this phone last saw it, and says from when', async () => {
    answer();
    FakeSocket.last.send(server.bowl());
    const lastHeard = Date.now();
    serverUp = false;
    // The page stays open for a minute without a network, and only then closes.
    await vi.advanceTimersByTimeAsync(60_000);
    leave();
    await openAgain();

    expect(store.getSnapshot()).toMatchObject({ savedAt: lastHeard, error: null });
    expectEverything();
  });

  it('goes back to the live match by itself', async () => {
    answer();
    leave();
    serverUp = false;
    await openAgain();
    server.bowlMany(130);
    serverUp = true;
    await vi.advanceTimersByTimeAsync(3_000);

    expect(store.getSnapshot().savedAt).toBeNull();
    expectEverything();
  });

  it('does not call an old saved match the one before this', async () => {
    answer();
    for (const ball of server.bowlMany(115)) FakeSocket.last.send(ball);
    for (const ball of server.bowlMany(10, bowled)) FakeSocket.last.send(ball);
    leave();
    serverUp = false;
    await openAgain();
    expect(store.getSnapshot().match?.run).toBe(1);
    server.bowlMany(3);
    serverUp = true;
    await vi.advanceTimersByTimeAsync(3_000);

    expect(store.getSnapshot().match).toMatchObject({ run: 2, previousResult: null });
  });

  it('shows the saved match while a slow network is still loading', async () => {
    answer();
    leave();
    const fast = fetch;
    vi.stubGlobal('fetch', async () => {
      await new Promise((resolve) => setTimeout(resolve, 8_000));
      return fast('/');
    });
    await openAgain();
    expect(store.getSnapshot().match).toBeNull();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(store.getSnapshot().savedAt).not.toBeNull();
    await vi.advanceTimersByTimeAsync(5_000);

    expect(store.getSnapshot().savedAt).toBeNull();
    expectEverything();
  });

  it('throws away a saved match it cannot read', async () => {
    localStorage.setItem('krikbuzz.match.demo', '{"at":1,"current":{"balls":7}}');
    serverUp = false;
    await openAgain();

    expect(store.getSnapshot()).toMatchObject({ match: null, savedAt: null });
    expect(localStorage.getItem('krikbuzz.match.demo')).toBeNull();
  });
});
