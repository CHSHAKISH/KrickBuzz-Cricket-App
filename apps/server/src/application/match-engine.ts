import type { Ball } from '@krikbuzz/shared';
import { applyDelivery, openInnings, type InningsState } from '@krikbuzz/shared/cricket';
import { chooseBowler, generateDelivery, type Random } from '../domain/delivery-generator.js';
import { squadById } from '../domain/teams.js';
import { AppError } from './errors.js';
import { toBallMessage } from './messages.js';
import type {
  BallReader,
  BallRecord,
  BallWriter,
  Log,
  MatchReader,
  MessagePublisher,
  NewBall,
} from './ports.js';
import { lineupsFor, replayRun } from './replay.js';

const MAX_ATTEMPTS = 3;

interface Position {
  run: number;
  lastSeq: number;
  innings: InningsState[];
}

export interface MatchEngineDependencies {
  matches: MatchReader;
  balls: BallReader & BallWriter;
  publisher: MessagePublisher;
  random: Random;
  log: Log;
}

/** Bowls the next ball of one match, moving on to a new innings or run when needed. */
export class MatchEngine {
  /** Kept in memory to avoid reloading every ball; saved balls remain the truth. */
  private position: Position | undefined;
  private last: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly matchId: string,
    private readonly deps: MatchEngineDependencies,
  ) {}

  /**
   * Callers in this process take turns. Other processes are handled by the
   * expected sequence number when the ball is saved.
   */
  bowl(): Promise<Ball> {
    const result = this.last.then(() => this.bowlNext());
    this.last = result.catch(() => undefined);
    return result;
  }

  private async bowlNext(): Promise<Ball> {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      const position = this.position ?? (await this.load());
      const { ball, next } = this.playBall(position);
      const saved = await this.deps.balls.append(ball, position.lastSeq);
      if (saved) {
        this.position = { ...next, lastSeq: saved.seq };
        const record: BallRecord = { ...ball, ...saved, liveLine: null };
        const message = toBallMessage(record);
        // Only after saving, so a ball that fans have seen can always be replayed.
        this.deps.publisher.publish(message);
        return message;
      }
      // Someone else added a ball, so our picture is old. Reload and try again.
      this.position = undefined;
    }
    throw new AppError('conflict', 'MATCH_BUSY', 'The match moved on. Please try again.');
  }

  private playBall(position: Position): { ball: NewBall; next: Omit<Position, 'lastSeq'> } {
    let { run, innings } = position;
    if (innings[1]?.end) {
      run += 1;
      innings = [];
    }
    let current = innings.at(-1);
    if (!current || current.end) {
      current = openInnings(lineupsFor(run), current);
      innings = [...innings, current];
    }

    const fielding = squadById(current.bowlingTeam);
    const bowler = chooseBowler(current, fielding, this.deps.random);
    const delivery = generateDelivery(current, fielding, this.deps.random);
    const { state, over, ball } = applyDelivery(current, bowler, delivery);

    return {
      next: { run, innings: [...innings.slice(0, -1), state] },
      ball: {
        matchId: this.matchId,
        run,
        innings: state.number,
        over,
        ball,
        striker: current.striker,
        nonStriker: current.nonStriker,
        bowler,
        ...delivery,
        scoreRuns: state.runs,
        scoreWickets: state.wickets,
        scoreLegalBalls: state.legalBalls,
        target: state.target,
        battingTeam: state.battingTeam,
        bowlingTeam: state.bowlingTeam,
        end: state.end,
      },
    };
  }

  private async load(): Promise<Position> {
    const match = await this.deps.matches.find(this.matchId);
    if (!match) throw new AppError('not_found', 'MATCH_NOT_FOUND', 'This match does not exist.');
    const { currentRun: run, lastSeq } = match;
    const records = await this.deps.balls.listRun(this.matchId, run);
    try {
      return { run, lastSeq, innings: replayRun(run, records) };
    } catch (err) {
      // For example, a release changed the squads mid-match. The show must go on.
      this.deps.log.error({ err, run }, 'could not resume the run; starting a new one');
      return { run: run + 1, lastSeq, innings: [] };
    }
  }
}
