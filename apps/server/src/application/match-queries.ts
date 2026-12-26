import type { BallsResponse, CurrentRun, MatchSummary, Scorecard } from '@krikbuzz/shared';
import { matchResult, toInningsScorecard } from '@krikbuzz/shared/cricket';
import { squadById } from '../domain/teams.js';
import { AppError } from './errors.js';
import { toBallMessage, toMatchSummary, toTeam } from './messages.js';
import type { BallReader, MatchReader, MatchRecord } from './ports.js';
import { lineupsFor, replayRun } from './replay.js';

/** Everything a fan can read about a match. */
export class MatchQueries {
  constructor(
    private readonly matches: MatchReader,
    private readonly balls: BallReader,
  ) {}

  async list(): Promise<MatchSummary[]> {
    return (await this.matches.list()).map(toMatchSummary);
  }

  async get(matchId: string): Promise<MatchSummary> {
    return toMatchSummary(await this.require(matchId));
  }

  async ballsSince(matchId: string, since: number): Promise<BallsResponse> {
    // Read the match first: a ball bowled in between then only makes the list
    // longer, and can never look like a gap.
    const match = await this.require(matchId);
    const records = await this.balls.listSince(matchId, since);
    const first = records[0]?.seq;
    const gap = first === undefined ? since < match.lastSeq : first !== since + 1;
    return { balls: records.map(toBallMessage), gap };
  }

  /** Recalculated from the saved balls, never from a separately stored copy. */
  async scorecard(matchId: string): Promise<Scorecard> {
    const { currentRun: run } = await this.require(matchId);
    const records = await this.balls.listRun(matchId, run);
    const innings = replayRun(run, records);
    return {
      matchId,
      run,
      lastSeq: records.at(-1)?.seq ?? 0,
      innings: innings.map((state) => toInningsScorecard(state, toTeam)),
      result: matchResult(innings[0], innings[1], (id) => squadById(id).name),
    };
  }

  /** All a fan's app needs to show the current run and keep it up to date by itself. */
  async currentRun(matchId: string): Promise<CurrentRun> {
    const { title, currentRun: run, lastSeq } = await this.require(matchId);
    const balls = (await this.balls.listRun(matchId, run)).map(toBallMessage);
    return {
      matchId,
      title,
      run,
      // A ball may have been bowled since the match was read, so trust the list.
      lastSeq: balls.at(-1)?.seq ?? lastSeq,
      teams: lineupsFor(run),
      balls,
    };
  }

  private async require(matchId: string): Promise<MatchRecord> {
    const match = await this.matches.find(matchId);
    if (!match) throw new AppError('not_found', 'MATCH_NOT_FOUND', 'This match does not exist.');
    return match;
  }
}
