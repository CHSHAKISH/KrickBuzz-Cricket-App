import type { MyPredictions, Prediction, PredictInput } from '@krikbuzz/shared';
import type { Bucket } from '@krikbuzz/shared/cricket';
import { api, ApiError } from '../api/client.js';
import type { Session, SessionStore } from '../auth/session-store.js';
import type { MatchStore } from '../match/match-store.js';
import { isFinished, type OverId } from './next-over.js';

/** The server scores an over just after its last ball. The random part spreads fans out. */
const scoringDelay = () => 700 + Math.random() * 1_500;

/**
 * The logged-in fan's predictions and place. It works only while a component is
 * reading it, and asks the server again only when one of their overs has finished.
 */
export class PredictionStore {
  private mine: MyPredictions | null = null;
  private readonly listeners = new Set<() => void>();
  private session: Session | null = null;
  private refresh: number | undefined;
  /** Counts our own guesses, to recognise an answer that was sent before the latest one. */
  private placed = 0;
  private unfollow: (() => void)[] = [];

  constructor(
    private readonly matchId: string,
    private readonly match: Pick<MatchStore, 'subscribe' | 'getSnapshot'>,
    private readonly sessions: Pick<SessionStore, 'subscribe' | 'getSnapshot' | 'logout'>,
  ) {}

  /** Null while nobody is logged in, and until the first answer arrives. */
  readonly getSnapshot = (): MyPredictions | null => this.mine;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    if (this.listeners.size === 1) this.start();
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) this.stop();
    };
  };

  /** Throws an ApiError with a message for the fan if the server refuses. */
  async place({ run, innings, over }: OverId, bucket: Bucket): Promise<void> {
    const { session } = this;
    if (!session) return;
    const input: PredictInput = { run, innings, over, bucket };
    try {
      const { prediction } = await api<{ prediction: Prediction }>(this.path, {
        method: 'POST',
        body: input,
        token: session.token,
      });
      if (this.session !== session) return;
      this.placed += 1;
      const { predictions = [], standing = null } = this.mine ?? {};
      this.set({ predictions: [prediction, ...predictions], standing });
      // A first guess puts the fan on the leaderboard.
      if (!standing) void this.load();
    } catch (error) {
      this.checkSession(error, session);
      // Perhaps they predicted on another device, so show what the server has.
      if (error instanceof ApiError && error.status === 409) void this.load();
      throw error;
    }
  }

  private get path(): string {
    return `/api/matches/${this.matchId}/predictions`;
  }

  private start(): void {
    this.unfollow = [
      this.sessions.subscribe(() => {
        this.followSession();
      }),
      this.match.subscribe(() => {
        this.checkFinished();
      }),
    ];
    const { session } = this;
    this.session = this.sessions.getSnapshot();
    if (session?.user.id !== this.session?.user.id) this.mine = null;
    void this.load();
  }

  private stop(): void {
    clearTimeout(this.refresh);
    this.refresh = undefined;
    for (const end of this.unfollow) end();
  }

  private followSession(): void {
    const before = this.session;
    this.session = this.sessions.getSnapshot();
    if (before?.user.id === this.session?.user.id) return;
    this.set(null);
    void this.load();
  }

  private checkFinished(): void {
    const { match } = this.match.getSnapshot();
    if (!match || this.refresh !== undefined) return;
    const waiting = this.mine?.predictions.some(
      (prediction) => prediction.status === 'open' && isFinished(prediction, match),
    );
    if (!waiting) return;
    // If the server has not scored it by then, the next ball brings us back here.
    this.refresh = window.setTimeout(() => {
      this.refresh = undefined;
      void this.load();
    }, scoringDelay());
  }

  private async load(): Promise<void> {
    const { session } = this;
    if (!session) return;
    try {
      const { placed } = this;
      const mine = await api<MyPredictions>(this.path, { token: session.token });
      if (this.session !== session) return;
      if (this.placed === placed) this.set(mine);
      else await this.load();
    } catch (error) {
      // What we already show stays. The next finished over tries again.
      this.checkSession(error, session);
    }
  }

  private checkSession(error: unknown, session: Session): void {
    const refused = error instanceof ApiError && error.status === 401;
    if (refused && this.sessions.getSnapshot() === session) this.sessions.logout();
  }

  private set(mine: MyPredictions | null): void {
    this.mine = mine;
    for (const listener of this.listeners) listener();
  }
}
