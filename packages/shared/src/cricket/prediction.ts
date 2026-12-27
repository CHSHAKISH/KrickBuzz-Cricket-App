import type { Ball } from '../ball.js';
import { BALLS_PER_OVER, MAX_WICKETS } from './innings.js';

/** How many runs an over brings, from fewest to most. Neighbours here are neighbouring buckets. */
export const BUCKETS = ['0-5', '6-10', '11+'] as const;

export type Bucket = (typeof BUCKETS)[number];

/** `runs` is everything the over added to the total, extras included. */
export function bucketOf(runs: number): Bucket {
  if (runs <= 5) return '0-5';
  return runs <= 10 ? '6-10' : '11+';
}

/** 10 for the right bucket, 3 for a neighbouring one. */
export function pointsFor(predicted: Bucket, actual: Bucket): number {
  const distance = Math.abs(BUCKETS.indexOf(predicted) - BUCKETS.indexOf(actual));
  if (distance === 0) return 10;
  return distance === 1 ? 3 : 0;
}

/** True for the last ball of an over, including an over cut short by the end of the innings. */
export function closesOver({
  legal,
  ball,
  score,
}: Pick<Ball, 'legal' | 'ball' | 'score'>): boolean {
  return (
    (legal && ball === BALLS_PER_OVER) ||
    score.wickets === MAX_WICKETS ||
    (score.target !== null && score.runs >= score.target)
  );
}
