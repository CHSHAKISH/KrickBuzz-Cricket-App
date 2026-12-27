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

export const EXACT_POINTS = 10;
export const NEIGHBOUR_POINTS = 3;

export function pointsFor(predicted: Bucket, actual: Bucket): number {
  const distance = Math.abs(BUCKETS.indexOf(predicted) - BUCKETS.indexOf(actual));
  if (distance === 0) return EXACT_POINTS;
  return distance === 1 ? NEIGHBOUR_POINTS : 0;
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
