import type { Ball, CommentaryMessage } from '@krikbuzz/shared';
import { toBallMessage } from './messages.js';
import type { BallReader, Log, MatchReader } from './ports.js';

export interface BallFeedOptions {
  /**
   * Recent balls held in memory, so a rush of reconnecting fans does not reach the
   * database. A ball takes well under 1 KB, so thousands fit easily.
   */
  keep: number;
  /** After this long without a ball, ask the database whether we missed one. */
  silenceMs: number;
}

/** One fan's connection, as the feed sees it. */
export interface FeedListener {
  /** Called once, before any ball. */
  welcome(info: { lastSeq: number; gap: boolean }): void;
  /** Sends missed balls. Resolves when the connection is ready for more. */
  replay(balls: readonly Ball[]): Promise<void>;
  live(ball: Ball): void;
  isOpen(): boolean;
}

const REPLAY_CHUNK = 250;
const CHECK_MS = 500;

/**
 * The ordered stream of one match in this process. Messages between servers can
 * be lost, repeated or arrive out of order; fans of this feed never notice,
 * because anything unexpected is settled by reading the saved balls.
 */
export class BallFeed {
  /** The newest balls, always without gaps. */
  private recent: Ball[] = [];
  private last = 0;
  private readonly listeners = new Set<FeedListener>();
  private catchingUp: Promise<void> | undefined;
  private catchUpAgain = false;
  private lastActivity = 0;
  /** True while balls turn up in the database without being announced to us. */
  private announcementsFailing = false;
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly matchId: string,
    private readonly matches: MatchReader,
    private readonly balls: BallReader,
    private readonly log: Log,
    private readonly options: BallFeedOptions,
  ) {}

  async start(): Promise<void> {
    const match = await this.matches.find(this.matchId);
    this.last = Math.max(0, (match?.lastSeq ?? 0) - this.options.keep);
    await this.catchUp();
    this.timer = setInterval(() => {
      void this.checkForSilence();
    }, CHECK_MS);
  }

  stop(): void {
    clearInterval(this.timer);
  }

  /** Accepts a ball announced by this or another server. */
  receive(ball: Ball): void {
    this.announcementsFailing = false;
    if (ball.seq <= this.last) return;
    if (ball.seq === this.last + 1 && !this.catchingUp) this.emit(ball);
    else void this.catchUp();
  }

  /** Puts a better line in a recent ball, for fans who receive that ball later. */
  amend({ seq, text }: CommentaryMessage): void {
    const index = this.recent.findIndex((ball) => ball.seq === seq);
    const ball = this.recent[index];
    if (ball) this.recent[index] = { ...ball, commentary: text };
  }

  /**
   * Sends every ball after `since`, in order, and then each new one.
   * Without `since`, only new balls are sent.
   */
  async join(since: number | undefined, listener: FeedListener): Promise<void> {
    // The fan may come from a server that is slightly ahead of this one.
    if (since !== undefined && since > this.last) await this.catchUp();

    let cursor = since ?? this.last;
    let gap = false;
    if (cursor > this.last) {
      // Still ahead of every saved ball, so the number cannot be right.
      cursor = this.last;
      gap = true;
    }

    let welcomed = false;
    const welcome = () => {
      if (!welcomed) listener.welcome({ lastSeq: this.last, gap });
      welcomed = true;
    };

    while (listener.isOpen()) {
      const oldest = this.recent[0]?.seq ?? this.last + 1;
      if (cursor >= oldest - 1) {
        const missed = this.recent.slice(cursor - oldest + 1);
        welcome();
        if (missed.length > REPLAY_CHUNK) {
          const part = missed.slice(0, REPLAY_CHUNK);
          await listener.replay(part);
          cursor = part.at(-1)?.seq ?? cursor;
          continue;
        }
        // No `await` from here on. Nothing else can run until the fan has joined,
        // so no ball can fall between the end of the replay and the live feed.
        void listener.replay(missed);
        this.listeners.add(listener);
        return;
      }
      const saved = await this.balls.listSince(this.matchId, cursor, REPLAY_CHUNK);
      // The database can be ahead of this feed. Those balls are still to come live,
      // so replaying them now would send them twice.
      const records = saved.filter(({ seq }) => seq <= this.last);
      const first = records[0];
      if (first?.seq !== cursor + 1) gap = true;
      welcome();
      await listener.replay(records.map(toBallMessage));
      cursor = records.at(-1)?.seq ?? oldest - 1;
    }
  }

  leave(listener: FeedListener): void {
    this.listeners.delete(listener);
  }

  /** Covers lost announcements, for example while Redis is down. */
  private async checkForSilence(): Promise<void> {
    const silent = performance.now() - this.lastActivity >= this.options.silenceMs;
    if (!silent && !this.announcementsFailing) return;
    const before = this.last;
    await this.catchUp();
    // Finding balls nobody announced means more will follow, so keep checking often.
    if (this.last > before) this.announcementsFailing = true;
  }

  private emit(ball: Ball): void {
    // Only possible if balls were cleaned up before this server read them.
    if (ball.seq !== this.last + 1) this.recent = [];
    this.recent.push(ball);
    if (this.recent.length > this.options.keep) this.recent.shift();
    this.last = ball.seq;
    this.lastActivity = performance.now();
    for (const listener of this.listeners) listener.live(ball);
  }

  /**
   * Reads whatever we do not have yet. Runs one at a time; a call during a run
   * adds another pass and waits for it.
   */
  private catchUp(): Promise<void> {
    this.catchUpAgain = true;
    this.catchingUp ??= this.readMissing();
    return this.catchingUp;
  }

  private async readMissing(): Promise<void> {
    try {
      do {
        this.catchUpAgain = false;
        const records = await this.balls.listSince(this.matchId, this.last, REPLAY_CHUNK);
        for (const record of records) this.emit(toBallMessage(record));
        if (records.length === REPLAY_CHUNK) this.catchUpAgain = true;
      } while (this.catchUpAgain);
      this.lastActivity = performance.now();
    } catch (err) {
      // The silence check tries again.
      this.log.error({ err, matchId: this.matchId }, 'could not load missed balls');
    } finally {
      // In the same step as the last check of catchUpAgain, so no request falls in between.
      this.catchingUp = undefined;
    }
  }
}
