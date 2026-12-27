import type {
  AlertSubscription,
  InningsNumber,
  LeaderboardEntry,
  MatchMessage,
  Prediction,
  ChatMessage,
} from '@krikbuzz/shared';
import type { Bucket, Extra, InningsEnd, Wicket } from '@krikbuzz/shared/cricket';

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
  /** What the AI wrote live for this ball, if anything. */
  liveLine: string | null;
  at: Date;
}

export interface NewBall extends Omit<BallRecord, 'seq' | 'at' | 'liveLine'> {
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

export interface LiveLine {
  matchId: string;
  seq: number;
  text: string;
  model: string;
}

export interface CommentaryWriter {
  /** False if this ball already has a live line. */
  save(line: LiveLine): Promise<boolean>;
}

export interface SavedSummary {
  matchId: string;
  run: number;
  innings: InningsNumber;
  text: string;
  /** Always three. */
  highlights: { title: string; detail: string }[];
  /** Null while it has only our own words. */
  model: string | null;
}

export interface SummaryRepository {
  /** False if this innings already has one. */
  add(summary: SavedSummary): Promise<boolean>;
  /** Puts the AI version in place of our own. False if an AI version is already there. */
  replace(summary: SavedSummary): Promise<boolean>;
  newest(matchId: string, limit: number): Promise<SavedSummary[]>;
}

export interface BallPruner {
  /** Deletes balls from all but the newest `keepRuns` runs of each match. */
  deleteOldRuns(keepRuns: number): Promise<number>;
}

export interface ChatRepository {
  /**
   * Counts one attempt to send. Returns 0 if it is allowed, or else how many milliseconds
   * the fan must wait. Exact even when attempts reach several servers at once.
   */
  countAttempt(userId: string, limit: number, windowMs: number): Promise<number>;
  save(matchId: string, userId: string, text: string): Promise<{ id: number; at: Date }>;
  /** The newest messages, oldest first. */
  newest(matchId: string, limit: number): Promise<ChatMessage[]>;
}

export interface ChatPruner {
  /** Deletes all but the newest `keep` messages of each match. */
  deleteOldMessages(keep: number): Promise<number>;
}

export interface SimulatorLease {
  /** Takes or renews the right to produce balls. False if another process holds it. */
  acquire(matchId: string, holder: string, ttlMs: number): Promise<boolean>;
  release(matchId: string, holder: string): Promise<void>;
}

export interface NewPrediction {
  matchId: string;
  userId: string;
  /** The current run if undefined. */
  run: number | undefined;
  innings: InningsNumber;
  over: number;
  bucket: Bucket;
}

export interface PredictionWriter {
  /**
   * Saves the prediction unless its over has started or the fan already has one for it.
   * Balls being saved at the same moment are taken into account.
   */
  place(
    prediction: NewPrediction,
  ): Promise<
    | { outcome: 'placed'; run: number }
    | { outcome: 'locked' | 'duplicate' | 'too_early' | 'match_not_found' }
  >;
}

export interface PredictionReader {
  /** This fan's predictions from `fromRun` on, newest over first. */
  listOf(matchId: string, userId: string, fromRun: number): Promise<Prediction[]>;
  /** The best fans over every run, or over one. */
  top(matchId: string, run: number | null, limit: number): Promise<LeaderboardEntry[]>;
  /** This fan's overall place; null if they never predicted. */
  standingOf(matchId: string, userId: string): Promise<LeaderboardEntry | null>;
}

export interface FinishedOver {
  run: number;
  innings: InningsNumber;
  over: number;
  /** Null if the innings ended before this over was bowled. */
  runs: number | null;
}

export interface PredictionScorer {
  /** Overs that are over but still have unscored predictions, oldest first. */
  listUnscored(matchId: string): Promise<FinishedOver[]>;
  /**
   * Gives the open predictions for this over their points and returns how many there
   * were. A second call finds none, so points can never be given twice.
   */
  score(
    matchId: string,
    over: FinishedOver,
    points: Readonly<Record<Bucket, number>>,
  ): Promise<number>;
  /** Closes the open predictions for an over that was never bowled. */
  cancel(matchId: string, over: FinishedOver): Promise<void>;
}

export interface Log {
  info(details: object, message: string): void;
  warn(details: object, message: string): void;
  error(details: object, message: string): void;
}

export interface MessagePublisher {
  /** Never throws and never waits: a delivery problem must not hold up the match. */
  publish(message: MatchMessage): void;
}

export interface MessageBus extends MessagePublisher {
  /** Returns a function that ends the subscription. */
  subscribe(handler: (message: MatchMessage) => void): () => void;
}

export interface AlertRepository {
  /** Turns alerts on for one run, or moves them to it. False if there are already `max`. */
  save(matchId: string, run: number, phone: AlertSubscription, max: number): Promise<boolean>;
  remove(endpoints: readonly string[]): Promise<void>;
  /** Forgets the phones of finished runs. */
  removeBefore(matchId: string, run: number): Promise<void>;
  /**
   * The phones that had no alert for `gapMs`, and counts this one as sent. A phone is
   * given to one caller only, even when several servers ask at the same moment.
   */
  claimDue(matchId: string, run: number, gapMs: number): Promise<AlertSubscription[]>;
}

export interface PushSender {
  /** Browsers need it to accept alerts from us and nobody else. */
  readonly publicKey: string;
  /** Never throws. `gone` means that this phone does not want alerts any more. */
  send(phone: AlertSubscription, payload: string): Promise<'sent' | 'gone' | 'failed'>;
}
