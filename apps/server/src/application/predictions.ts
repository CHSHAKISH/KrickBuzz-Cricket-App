import type {
  Leaderboard,
  LeaderboardScope,
  MyPredictions,
  PredictInput,
  Prediction,
} from '@krikbuzz/shared';
import { AppError } from './errors.js';
import type { MatchReader, PredictionReader, PredictionWriter } from './ports.js';

const LEADERBOARD_SIZE = 50;

/** What fans can do with predictions. Scoring them is the job of PredictionJudge. */
export class Predictions {
  constructor(
    private readonly matches: MatchReader,
    private readonly predictions: PredictionReader & PredictionWriter,
  ) {}

  async place(matchId: string, userId: string, input: PredictInput): Promise<Prediction> {
    const { innings, over, bucket } = input;
    const result = await this.predictions.place({
      matchId,
      userId,
      run: input.run,
      innings,
      over,
      bucket,
    });
    switch (result.outcome) {
      case 'placed':
        return { run: result.run, innings, over, bucket, status: 'open', runs: null, points: null };
      case 'locked':
        throw new AppError(
          'conflict',
          'OVER_LOCKED',
          'This over has already started. Predict the next one.',
        );
      case 'duplicate':
        throw new AppError(
          'conflict',
          'ALREADY_PREDICTED',
          'You have already made a prediction for this over.',
        );
      case 'too_early':
        throw new AppError('conflict', 'TOO_EARLY', 'Predictions for this match are not open yet.');
      case 'match_not_found':
        throw notFound();
    }
  }

  async leaderboard(matchId: string, scope: LeaderboardScope): Promise<Leaderboard> {
    const { currentRun } = await this.require(matchId);
    const run = scope === 'run' ? currentRun : null;
    const leaderboard = await this.predictions.top(matchId, run, LEADERBOARD_SIZE);
    return { matchId, scope, leaderboard };
  }

  async mine(matchId: string, userId: string): Promise<MyPredictions> {
    const { currentRun } = await this.require(matchId);
    const [predictions, standing] = await Promise.all([
      this.predictions.listOf(matchId, userId, currentRun),
      this.predictions.standingOf(matchId, userId),
    ]);
    return { predictions, standing };
  }

  private async require(matchId: string) {
    const match = await this.matches.find(matchId);
    if (!match) throw notFound();
    return match;
  }
}

const notFound = () => new AppError('not_found', 'MATCH_NOT_FOUND', 'This match does not exist.');
