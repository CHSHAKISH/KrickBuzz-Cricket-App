import type { BallsResponse, InningsScorecard, MatchSummary, Scorecard } from '@krikbuzz/shared';
import { formatOvers, runRate, strikeRate, type InningsState } from '../domain/innings.js';
import { matchResult } from '../domain/result.js';
import { squadById } from '../domain/teams.js';
import { AppError } from './errors.js';
import { toBallMessage, toMatchSummary, toScore, toTeam } from './messages.js';
import type { BallReader, MatchReader, MatchRecord } from './ports.js';
import { replayRun } from './replay.js';

function toInningsScorecard(state: InningsState): InningsScorecard {
  const { extras } = state;
  const playing = state.end === null;
  return {
    innings: state.number,
    battingTeam: toTeam(state.battingTeam),
    bowlingTeam: toTeam(state.bowlingTeam),
    score: toScore(state.runs, state.wickets, state.legalBalls, state.target),
    complete: !playing,
    batters: state.batters.map((batter) => ({
      ...batter,
      strikeRate: strikeRate(batter.runs, batter.balls),
    })),
    bowlers: state.bowlers.map(({ name, legalBalls, maidens, runs, wickets }) => ({
      name,
      overs: formatOvers(legalBalls),
      maidens,
      runs,
      wickets,
      economy: runRate(runs, legalBalls),
    })),
    extras: {
      wides: extras.wide,
      noBalls: extras.no_ball,
      byes: extras.bye,
      legByes: extras.leg_bye,
      total: extras.wide + extras.no_ball + extras.bye + extras.leg_bye,
    },
    fallOfWickets: state.fallOfWickets.map(({ wicket, runs, legalBalls, player }) => ({
      wicket,
      runs,
      overs: formatOvers(legalBalls),
      player,
    })),
    striker: playing ? state.striker : null,
    nonStriker: playing ? state.nonStriker : null,
    bowler: playing ? state.bowler : null,
  };
}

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
      innings: innings.map(toInningsScorecard),
      result: matchResult(innings[0], innings[1], (id) => squadById(id).name),
    };
  }

  private async require(matchId: string): Promise<MatchRecord> {
    const match = await this.matches.find(matchId);
    if (!match) throw new AppError('not_found', 'MATCH_NOT_FOUND', 'This match does not exist.');
    return match;
  }
}
