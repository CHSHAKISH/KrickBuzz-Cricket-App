import type { InningsNumber } from '@krikbuzz/shared';
import { BALLS_PER_OVER, closesOver, MAX_OVERS } from '@krikbuzz/shared/cricket';
import type { MatchState } from '../match/match-state.js';

export interface OverId {
  readonly run: number;
  readonly innings: InningsNumber;
  readonly over: number;
}

export const isSameOver = (a: OverId, b: OverId): boolean =>
  a.run === b.run && a.innings === b.innings && a.over === b.over;

/** The over fans can predict now: the one after the over being bowled. */
export function nextOver(match: MatchState): OverId {
  const { run } = match;
  const innings = match.innings.at(-1);
  const last = match.balls.at(-1);
  if (!innings || !last) return { run, innings: 1, over: 1 };
  if (!innings.end && last.over < MAX_OVERS) {
    return { run, innings: innings.number, over: last.over + 1 };
  }
  return innings.number === 1
    ? { run, innings: 2, over: 1 }
    : { run: run + 1, innings: 1, over: 1 };
}

/** Legal balls still to come before the next over starts, unless the innings ends first. */
export function ballsUntilLock(match: MatchState): number {
  const last = match.balls.at(-1);
  if (!last || match.innings.at(-1)?.end) return 0;
  return BALLS_PER_OVER - (last.legal ? last.ball : last.ball - 1);
}

/** True once nothing more can happen in this over, so the server will have scored it. */
export function isFinished(over: OverId, match: MatchState): boolean {
  if (over.run !== match.run) return over.run < match.run;
  const last = match.balls.at(-1);
  if (!last) return false;
  if (over.innings !== last.innings) return over.innings < last.innings;
  if (match.innings.at(-1)?.end) return true;
  return over.over < last.over || (over.over === last.over && closesOver(last));
}

/** The guess for the over being bowled right now, if there is one. */
export const isBeingBowled = (over: OverId, match: MatchState): boolean => {
  const last = match.balls.at(-1);
  return last !== undefined && isSameOver(over, last);
};
