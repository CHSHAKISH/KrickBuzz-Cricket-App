import type { Ball, CurrentRun, LeaderboardMessage, LiveMessage } from '@krikbuzz/shared';
import { api, ApiError } from '../api/client.js';
import { LiveConnection, type ConnectionStatus } from './live-connection.js';
import { addBall, amendBall, fromCurrentRun, type MatchState } from './match-state.js';
import { readSavedMatch, saveMatch } from './saved-match.js';

export interface MatchSnapshot {
  /** Null until the match has loaded for the first time. */
  readonly match: MatchState | null;
  readonly connection: ConnectionStatus;
  /** Why the first load failed. Later failures only show in `connection`. */
  readonly error: string | null;
  /** The latest over that was scored for predictions, while we were connected. */
  readonly overResult: LeaderboardMessage | null;
  /** Set while we show the copy kept on this phone: when the server last sent it. */
  readonly savedAt: number | null;
}

/** After this long away, one compressed download is smaller than replaying every ball. */
const RELOAD_AFTER_MS = 2 * 60_000;
const RETRY_LOAD_MS = 3_000;
/** On a very slow network the saved copy appears after this long. */
const SHOW_SAVED_AFTER_MS = 3_000;
const SAVE_EVERY_MS = 15_000;

/**
 * The live match for the whole app. It loads the current run once, then keeps
 * it up to date from the WebSocket. React reads it through `useMatch`.
 */
export class MatchStore {
  private snapshot: MatchSnapshot = {
    match: null,
    connection: 'connecting',
    error: null,
    overResult: null,
    savedAt: null,
  };
  private readonly listeners = new Set<() => void>();
  private readonly followers = new Set<(message: LiveMessage) => void>();
  private readonly connection: LiveConnection;
  private loading = false;
  /** Balls that arrived while the match was being loaded. */
  private waiting: Ball[] = [];
  private retry: number | undefined;
  private showSaved: number | undefined;
  private save: number | undefined;
  /** When the server last told us the score. */
  private lastBallAt = 0;
  private running = false;

  constructor(private readonly matchId: string) {
    this.connection = new LiveConnection({
      url: () => this.socketUrl(),
      onMessage: (message) => {
        this.receive(message);
      },
      onStatus: (connection) => {
        if (connection !== this.snapshot.connection) this.update({ connection });
      },
    });
  }

  readonly getSnapshot = (): MatchSnapshot => this.snapshot;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Hands over every live message, for parts of the app that are not about the score. */
  readonly follow = (follower: (message: LiveMessage) => void): (() => void) => {
    this.followers.add(follower);
    return () => {
      this.followers.delete(follower);
    };
  };

  start(): void {
    this.running = true;
    window.addEventListener('pagehide', this.keep);
    document.addEventListener('visibilitychange', this.keep);
    this.save = window.setInterval(this.keep, SAVE_EVERY_MS);
    this.showSaved = window.setTimeout(() => {
      this.useSaved();
    }, SHOW_SAVED_AFTER_MS);
    void this.load();
  }

  stop(): void {
    this.running = false;
    clearTimeout(this.retry);
    clearTimeout(this.showSaved);
    clearInterval(this.save);
    window.removeEventListener('pagehide', this.keep);
    document.removeEventListener('visibilitychange', this.keep);
    this.connection.stop();
  }

  /** Also used by the "Try again" button. */
  readonly load = async (): Promise<void> => {
    if (this.loading) return;
    this.loading = true;
    clearTimeout(this.retry);
    try {
      const current = await api<CurrentRun>(`/api/matches/${this.matchId}/current`);
      // A saved copy may be days old, so it says nothing about the match before this one.
      const before = this.snapshot.savedAt === null ? this.snapshot.match : null;
      // The answer can be older than what we already show.
      if (!before || current.lastSeq >= before.lastSeq) {
        this.update({ match: fromCurrentRun(current, before), error: null, savedAt: null });
      }
      clearTimeout(this.showSaved);
      this.lastBallAt = Date.now();
      this.loading = false;
      this.addWaiting();
      if (this.isRunning()) this.connection.start();
    } catch (error) {
      this.loading = false;
      this.waiting = [];
      if (!this.isRunning()) return;
      this.useSaved();
      if (!this.snapshot.match) {
        const message = error instanceof ApiError ? error.message : 'The match could not be shown.';
        this.update({ error: message });
      }
      this.retry = window.setTimeout(() => void this.load(), RETRY_LOAD_MS);
    }
  };

  /** Shows the match as this phone last saw it, until the server can be reached. */
  private useSaved(): void {
    if (this.snapshot.match) return;
    const saved = readSavedMatch(this.matchId);
    if (!saved) return;
    const connection = navigator.onLine ? 'reconnecting' : 'offline';
    this.update({ match: saved.match, savedAt: saved.at, connection, error: null });
  }

  private readonly keep = (): void => {
    const { match, savedAt } = this.snapshot;
    if (match && savedAt === null) saveMatch(this.matchId, match, this.lastBallAt);
  };

  /** A method, because the answer can change while `load` is waiting. */
  private isRunning(): boolean {
    return this.running;
  }

  private receive(message: LiveMessage): void {
    for (const follower of this.followers) follower(message);
    // Types this version does not know are ignored, so the server can add new ones.
    switch (message.type) {
      case 'welcome':
        // Some balls we asked for no longer exist, so start again from the full run.
        if (message.gap) void this.load();
        break;
      case 'ball':
        this.waiting.push(message);
        if (!this.loading) this.addWaiting();
        break;
      case 'commentary': {
        const { match } = this.snapshot;
        if (match) this.update({ match: amendBall(match, message.seq, message.text) });
        break;
      }
      case 'leaderboard':
        this.update({ overResult: message });
        break;
    }
  }

  private addWaiting(): void {
    const balls = this.waiting;
    this.waiting = [];
    let { match } = this.snapshot;
    for (const [index, ball] of balls.entries()) {
      const next: MatchState | null = match && addBall(match, ball);
      if (!next) {
        this.waiting = balls.slice(index);
        break;
      }
      match = next;
    }
    if (balls.length > 0) this.lastBallAt = Date.now();
    if (match !== this.snapshot.match) this.update({ match });
    if (this.waiting.length > 0) void this.load();
  }

  private socketUrl(): string {
    // Balls sent straight after connecting wait until the reload has finished.
    if (Date.now() - this.lastBallAt > RELOAD_AFTER_MS) {
      void this.load();
      return this.address();
    }
    return this.address(this.snapshot.match?.lastSeq);
  }

  private address(since?: number): string {
    const url = new URL('/ws', window.location.href);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    url.searchParams.set('matchId', this.matchId);
    if (since !== undefined) url.searchParams.set('since', String(since));
    return url.href;
  }

  private update(change: Partial<MatchSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...change };
    for (const listener of this.listeners) listener();
  }
}
