import { describe, expect, it } from 'vitest';
import { bucketOf, closesOver, pointsFor } from './prediction.js';

describe('bucketOf', () => {
  it.each([
    [0, '0-5'],
    [5, '0-5'],
    [6, '6-10'],
    [10, '6-10'],
    [11, '11+'],
    [36, '11+'],
  ])('puts %i runs in %s', (runs, bucket) => {
    expect(bucketOf(runs)).toBe(bucket);
  });
});

describe('pointsFor', () => {
  it.each([
    ['0-5', '0-5', 10],
    ['6-10', '6-10', 10],
    ['11+', '11+', 10],
    ['0-5', '6-10', 3],
    ['6-10', '0-5', 3],
    ['6-10', '11+', 3],
    ['11+', '6-10', 3],
    ['0-5', '11+', 0],
    ['11+', '0-5', 0],
  ] as const)('gives a guess of %s when it was %s: %i', (predicted, actual, points) => {
    expect(pointsFor(predicted, actual)).toBe(points);
  });
});

describe('closesOver', () => {
  const score = { runs: 50, wickets: 3, legalBalls: 36, overs: '6.0', runRate: 8.33, target: null };

  it('is the sixth legal ball, not a wide bowled in its place', () => {
    expect(closesOver({ legal: true, ball: 6, score })).toBe(true);
    expect(closesOver({ legal: false, ball: 6, score })).toBe(false);
    expect(closesOver({ legal: true, ball: 5, score })).toBe(false);
  });

  it('is also the ball that ends the innings in the middle of an over', () => {
    expect(closesOver({ legal: true, ball: 2, score: { ...score, wickets: 10 } })).toBe(true);
    expect(closesOver({ legal: false, ball: 2, score: { ...score, target: 50 } })).toBe(true);
    expect(closesOver({ legal: true, ball: 2, score: { ...score, target: 51 } })).toBe(false);
  });
});
