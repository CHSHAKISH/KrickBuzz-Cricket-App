import type { Ball } from '@krikbuzz/shared';
import type { Extra, Wicket } from '../domain/delivery.js';
import type { InningsEnd, InningsNumber } from '../domain/innings.js';

/** A saved ball. `score*` is the innings total straight after it. */
export interface BallRecord {
  matchId: string;
  seq: number;
  run: number;
  innings: InningsNumber;
  over: number;
  ball: number;
  striker: string;
  nonStriker: string;
  bowler: string;
  batRuns: number;
  extra: Extra | null;
  wicket: Wicket | null;
  scoreRuns: number;
  scoreWickets: number;
  scoreLegalBalls: number;
  target: number | null;
  at: Date;
}

export interface NewBall extends Omit<BallRecord, 'seq' | 'at'> {
  battingTeam: string;
  bowlingTeam: string;
  end: InningsEnd | null;
}

export interface InningsRecord {
  innings: InningsNumber;
  battingTeam: string;
  bowlingTeam: string;
  target: number | null;
  runs: number;
  wickets: number;
  legalBalls: number;
  end: InningsEnd | null;
}

export interface MatchRecord {
  id: string;
  title: string;
  lastSeq: number;
  currentRun: number;
  /** Innings of the current run, in order. */
  innings: InningsRecord[];
}

export interface MatchReader {
  list(): Promise<MatchRecord[]>;
  find(matchId: string): Promise<MatchRecord | null>;
}

export interface BallReader {
  /** Saved balls after `since`, in order: all of them, or the first `limit`. */
  listSince(matchId: string, since: number, limit?: number): Promise<BallRecord[]>;
  listRun(matchId: string, run: number): Promise<BallRecord[]>;
}

export interface BallWriter {
  /**
   * Saves the ball, its sequence number and the new score together.
   * Returns null, saving nothing, if `expectedLastSeq` is out of date
   * because someone else has added a ball.
   */
  append(ball: NewBall, expectedLastSeq: number): Promise<{ seq: number; at: Date } | null>;
}

export interface BallPruner {
  /** Deletes balls from all but the newest `keepRuns` runs of each match. */
  deleteOldRuns(keepRuns: number): Promise<number>;
}

export interface SimulatorLease {
  /** Takes or renews the right to produce balls. False if another process holds it. */
  acquire(matchId: string, holder: string, ttlMs: number): Promise<boolean>;
  release(matchId: string, holder: string): Promise<void>;
}

export interface Log {
  info(details: object, message: string): void;
  warn(details: object, message: string): void;
  error(details: object, message: string): void;
}

/** Something every fan watching a match should receive. */
export type MatchMessage = Ball;

export interface MessagePublisher {
  /** Never throws and never waits: a delivery problem must not hold up the match. */
  publish(message: MatchMessage): void;
}

export interface MessageBus extends MessagePublisher {
  /** Returns a function that ends the subscription. */
  subscribe(handler: (message: MatchMessage) => void): () => void;
}
