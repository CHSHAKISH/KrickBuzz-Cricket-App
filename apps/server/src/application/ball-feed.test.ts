import type { Ball } from '@krikbuzz/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BallFeed, type FeedListener } from './ball-feed.js';
import { toBallMessage } from './messages.js';
import type { BallReader, BallRecord, MatchReader } from './ports.js';

const log = { info: () => undefined, warn: () => undefined, error: () => undefined };
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function record(seq: number): BallRecord {
  return {
    matchId: 'demo',
    seq,
    run: 1,
    innings: 1,
    over: 1,
    ball: 1,
    striker: 'A',
    nonStriker: 'B',
    bowler: 'C',
    batRuns: 0,
    extra: null,
    wicket: null,
    scoreRuns: 0,
    scoreWickets: 0,
    scoreLegalBalls: 1,
    target: null,
    liveLine: null,
    at: new Date(0),
  };
}

/** Stands in for the database, with reads that take a moment. */
class FakeStore implements MatchReader, BallReader {
  saved: BallRecord[] = [];
  reads = 0;
  delay = () => 1;

  save(): Ball {
    const ball = record((this.saved.at(-1)?.seq ?? 0) + 1);
    this.saved.push(ball);
    return toBallMessage(ball);
  }
  list = () => Promise.resolve([]);
  listRun = () => Promise.resolve([]);
  find = () =>
    Promise.resolve({
      id: 'demo',
      title: '',
      lastSeq: this.saved.at(-1)?.seq ?? 0,
      currentRun: 1,
      innings: [],
    });
  async listSince(_matchId: string, since: number, limit = Infinity): Promise<BallRecord[]> {
    this.reads += 1;
    const found = this.saved.filter(({ seq }) => seq > since).slice(0, limit);
    await pause(this.delay());
    return found;
  }
}

class Fan implements FeedListener {
  seqs: number[] = [];
  info: { lastSeq: number; gap: boolean } | undefined;
  open = true;

  welcome(info: { lastSeq: number; gap: boolean }) {
    expect(this.seqs).toEqual([]);
    expect(this.info).toBeUndefined();
    this.info = info;
  }
  async replay(balls: readonly Ball[]) {
    this.seqs.push(...balls.map(({ seq }) => seq));
    await pause(1);
  }
  live(ball: Ball) {
    this.seqs.push(ball.seq);
  }
  isOpen() {
    return this.open;
  }
}

const range = (from: number, to: number) =>
  Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

let feed: BallFeed;
async function start(saved: number, options = {}) {
  const store = new FakeStore();
  for (let i = 0; i < saved; i += 1) store.save();
  feed = new BallFeed('demo', store, store, log, { keep: 10, silenceMs: 60_000, ...options });
  await feed.start();
  return store;
}
async function join(since?: number) {
  const fan = new Fan();
  await feed.join(since, fan);
  return fan;
}
afterEach(() => {
  feed.stop();
});

describe('joining', () => {
  it('sends only new balls when no `since` is given', async () => {
    const store = await start(5);
    const fan = await join();
    feed.receive(store.save());

    expect(fan.info).toEqual({ lastSeq: 5, gap: false });
    expect(fan.seqs).toEqual([6]);
  });

  it('answers a short absence from memory, without the database', async () => {
    const store = await start(50);
    const reads = store.reads;
    const fan = await join(45);

    expect(fan.seqs).toEqual(range(46, 50));
    expect(store.reads).toBe(reads);
  });

  it('replays a long absence in several parts', async () => {
    await start(700);

    expect((await join(3)).seqs).toEqual(range(4, 700));
    expect((await join(0)).seqs).toEqual(range(1, 700));
  });

  it('includes balls bowled while the replay is still running', async () => {
    const store = await start(600);
    const fan = new Fan();
    const joining = feed.join(0, fan);
    for (let i = 0; i < 5; i += 1) {
      feed.receive(store.save());
      await pause(1);
    }
    await joining;
    feed.receive(store.save());

    expect(fan.seqs).toEqual(range(1, 606));
  });

  it('reports a gap when the requested balls were cleaned up', async () => {
    const store = await start(100);
    store.saved = store.saved.filter(({ seq }) => seq > 60);
    const fan = await join(20);

    expect(fan.info?.gap).toBe(true);
    expect(fan.seqs).toEqual(range(61, 100));
  });

  it('catches up when the fan has already seen more than this server', async () => {
    const store = await start(20);
    store.save();
    store.save();
    const fan = await join(21);

    expect(fan.info).toEqual({ lastSeq: 22, gap: false });
    expect(fan.seqs).toEqual([22]);
  });

  it('still delivers live balls when `since` is impossibly high', async () => {
    const store = await start(5);
    const fan = await join(9_999);
    feed.receive(store.save());

    expect(fan.info).toEqual({ lastSeq: 5, gap: true });
    expect(fan.seqs).toEqual([6]);
  });

  it('replays the better line once a ball has one', async () => {
    await start(20);
    feed.amend({ type: 'commentary', matchId: 'demo', seq: 19, text: 'What a moment!' });
    feed.amend({ type: 'commentary', matchId: 'demo', seq: 3, text: 'Long forgotten.' });
    const lines: string[] = [];
    const fan = new Fan();
    fan.replay = (balls) => {
      lines.push(...balls.map(({ commentary }) => commentary));
      return Promise.resolve();
    };
    await feed.join(17, fan);

    expect(lines).toHaveLength(3);
    expect(lines[1]).toBe('What a moment!');
  });

  it('stops replaying to a fan who has left', async () => {
    await start(900);
    const fan = new Fan();
    const joining = feed.join(0, fan);
    fan.open = false;
    await joining;

    expect(fan.seqs.length).toBeLessThan(900);
  });
});

describe('unreliable messages between servers', () => {
  it('fills in a lost message before sending the next ball', async () => {
    const store = await start(3);
    const fan = await join(3);
    store.save();
    feed.receive(store.save());

    await vi.waitFor(() => {
      expect(fan.seqs).toEqual([4, 5]);
    });
  });

  it('ignores repeats', async () => {
    const store = await start(3);
    const fan = await join(3);
    const ball = store.save();
    feed.receive(ball);
    feed.receive(ball);

    expect(fan.seqs).toEqual([4]);
  });

  it('notices saved balls even if no message ever arrives', async () => {
    const store = await start(3, { silenceMs: 20 });
    const fan = await join(3);
    store.save();
    store.save();

    await vi.waitFor(() => {
      expect(fan.seqs).toEqual([4, 5]);
    });
  });

  it('keeps checking often until announcements work again', async () => {
    const store = await start(3, { silenceMs: 2_500 });
    const fan = await join(3);
    store.save();
    await vi.waitFor(() => {
      expect(fan.seqs).toEqual([4]);
    }, 8_000);

    // Found at the next check, without another full silence.
    store.save();
    await vi.waitFor(() => {
      expect(fan.seqs).toEqual([4, 5]);
    }, 2_000);

    feed.receive(store.save());
    const reads = store.reads;
    await pause(550);
    expect(store.reads).toBe(reads);
  });

  it('replays from memory without the database, however much was missed', async () => {
    const store = await start(900, { keep: 1_000 });
    const reads = store.reads;

    expect((await join(0)).seqs).toEqual(range(1, 900));
    expect(store.reads).toBe(reads);
  });

  it.each([10, 350, 2_000])('gives every fan every ball once, in order (keep %i)', async (keep) => {
    const store = await start(400, { silenceMs: 20, keep });
    store.delay = () => Math.random() * 4;
    const joined: { fan: Fan; since: number }[] = [];
    const joining: Promise<void>[] = [];

    for (let i = 0; i < 300; i += 1) {
      const ball = store.save();
      const luck = Math.random();
      if (luck < 0.6) feed.receive(ball);
      else if (luck < 0.8)
        setTimeout(() => {
          feed.receive(ball);
          feed.receive(ball);
        }, Math.random() * 10);
      // Otherwise the message is lost.

      const since = Math.floor(Math.random() * (ball.seq + 1));
      const fan = new Fan();
      joined.push({ fan, since });
      joining.push(feed.join(since, fan));
      if (i % 3 === 0) await pause(1);
    }
    await Promise.all(joining);

    await vi.waitFor(() => {
      for (const { fan } of joined) expect(fan.seqs.at(-1)).toBe(700);
    });
    for (const { fan, since } of joined) {
      expect(fan.seqs).toEqual(range(since + 1, 700));
      expect(fan.info?.gap).toBe(false);
    }
  });
});
