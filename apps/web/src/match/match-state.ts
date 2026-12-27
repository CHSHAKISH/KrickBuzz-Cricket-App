import type { Ball, CurrentRun, Team } from '@krikbuzz/shared';
import {
  matchResult,
  playBall,
  replayBalls,
  type InningsState,
  type Lineups,
} from '@krikbuzz/shared/cricket';

/** One run of the match, exactly as far as this phone has seen it. Never changed in place. */
export interface MatchState {
  readonly title: string;
  readonly run: number;
  readonly lastSeq: number;
  readonly teams: Lineups;
  readonly innings: readonly InningsState[];
  /** Every ball of this run, oldest first. */
  readonly balls: readonly Ball[];
  /** How the run before this one ended, if we were watching. */
  readonly previousResult: string | null;
}

export function fromCurrentRun(current: CurrentRun, before: MatchState | null): MatchState {
  const { title, run, lastSeq, teams, balls } = current;
  const previousResult =
    before && before.run < run ? resultOf(before) : (before?.previousResult ?? null);
  return {
    title,
    run,
    lastSeq,
    teams,
    balls,
    innings: replayBalls(teams, balls),
    previousResult,
  };
}

/**
 * Adds a ball. A ball we already have changes nothing. Returns null when the
 * phone cannot go on by itself and must load the match again: a ball is
 * missing, a new run has started, or our score differs from the server's.
 */
export function addBall(state: MatchState, ball: Ball): MatchState | null {
  if (ball.seq <= state.lastSeq) return state;
  if (ball.seq !== state.lastSeq + 1 || ball.run !== state.run) return null;
  try {
    return {
      ...state,
      lastSeq: ball.seq,
      innings: playBall(state.teams, state.innings, ball),
      balls: [...state.balls, ball],
    };
  } catch {
    return null;
  }
}

/** Replaces the line of one ball. The rest of the match stays as it is. */
export function amendBall(state: MatchState, seq: number, commentary: string): MatchState {
  const index = state.balls.findIndex((ball) => ball.seq === seq);
  const ball = state.balls[index];
  return ball ? { ...state, balls: state.balls.with(index, { ...ball, commentary }) } : state;
}

export function teamOf(state: Pick<MatchState, 'teams'>, id: string): Team {
  const team = state.teams.find((candidate) => candidate.id === id) ?? state.teams[0];
  return { id: team.id, name: team.name, shortName: team.shortName };
}

export function resultOf(state: MatchState): string | null {
  return matchResult(state.innings[0], state.innings[1], (id) => teamOf(state, id).name);
}
