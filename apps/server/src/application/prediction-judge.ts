import type { Ball } from '@krikbuzz/shared';
import { bucketOf, BUCKETS, closesOver, pointsFor, type Bucket } from '@krikbuzz/shared/cricket';
import type { Log, MessagePublisher, PredictionReader, PredictionScorer } from './ports.js';

const TOP = 10;

/**
 * Gives points once an over is finished. It runs after the ball has gone out, so it
 * can never delay the match. Each time it scores every over still waiting, so an
 * over missed because of a restart or a database problem is scored with the next one.
 */
export class PredictionJudge {
  private working: Promise<void> | undefined;
  private again = false;

  constructor(
    private readonly matchId: string,
    private readonly predictions: PredictionScorer & Pick<PredictionReader, 'top'>,
    private readonly publisher: MessagePublisher,
    private readonly log: Log,
  ) {}

  /** Several servers may see the same ball. The database lets only one of them give points. */
  onBall(ball: Ball): void {
    if (ball.matchId === this.matchId && closesOver(ball)) void this.scoreFinished();
  }

  /** Runs one at a time; a call during a run adds another pass. Never rejects. */
  scoreFinished(): Promise<void> {
    this.again = true;
    this.working ??= this.work();
    return this.working;
  }

  private async work(): Promise<void> {
    try {
      while (this.again) {
        this.again = false;
        await this.scoreOnce();
      }
    } catch (err) {
      this.log.error({ err, matchId: this.matchId }, 'could not score predictions');
    } finally {
      this.working = undefined;
    }
  }

  private async scoreOnce(): Promise<void> {
    const { matchId } = this;
    for (const finished of await this.predictions.listUnscored(matchId)) {
      const { run, innings, over, runs } = finished;
      if (runs === null) {
        await this.predictions.cancel(matchId, finished);
        continue;
      }
      const bucket = bucketOf(runs);
      const count = await this.predictions.score(matchId, finished, pointsPerGuess(bucket));
      // Another server was faster, and tells the fans itself.
      if (count === 0) continue;
      this.log.info({ run, innings, over, runs, predictions: count }, 'scored an over');
      this.publisher.publish({
        type: 'leaderboard',
        matchId,
        run,
        innings,
        over,
        runs,
        bucket,
        leaderboard: await this.predictions.top(matchId, null, TOP),
      });
    }
  }
}

function pointsPerGuess(actual: Bucket): Record<Bucket, number> {
  const entries = BUCKETS.map((guess) => [guess, pointsFor(guess, actual)] as const);
  return Object.fromEntries(entries) as Record<Bucket, number>;
}
