import type { InningsState } from '@krikbuzz/shared/cricket';
import { BALLS_PER_OVER, MAX_OVERS, runRate } from '@krikbuzz/shared/cricket';

export interface Chase {
  runsNeeded: number;
  ballsLeft: number;
  requiredRate: number;
}

/** What the second team still needs. Null in the first innings and once it is over. */
export function chaseOf({ target, runs, legalBalls, end }: InningsState): Chase | null {
  if (target === null || end) return null;
  const ballsLeft = MAX_OVERS * BALLS_PER_OVER - legalBalls;
  const runsNeeded = target - runs;
  return { runsNeeded, ballsLeft, requiredRate: runRate(runsNeeded, ballsLeft) };
}
