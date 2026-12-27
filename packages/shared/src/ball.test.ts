import { describe, expect, it } from 'vitest';
import { ballSchema, type Ball } from './ball.js';

const wide: Ball = {
  type: 'ball',
  matchId: 'demo',
  seq: 41,
  run: 1,
  innings: 1,
  over: 7,
  ball: 3,
  legal: false,
  striker: 'A',
  nonStriker: 'B',
  bowler: 'C',
  runs: 1,
  batRuns: 0,
  extra: { kind: 'wide', runs: 1 },
  wicket: null,
  score: { runs: 52, wickets: 1, legalBalls: 38, overs: '6.2', runRate: 8.21, target: null },
  commentary: 'C strays, and it is called wide.',
  at: '2026-12-26T10:00:00.000Z',
};

describe('ballSchema', () => {
  it('accepts a complete ball', () => {
    expect(ballSchema.parse(wide)).toEqual(wide);
  });

  it.each([
    ['a zero sequence number', { seq: 0 }],
    ['an over above 20', { over: 21 }],
    ['a third innings', { innings: 3 }],
    ['overs written as a decimal', { score: { ...wide.score, overs: '6.7' } }],
  ])('rejects %s', (_name, change) => {
    expect(ballSchema.safeParse({ ...wide, ...change }).success).toBe(false);
  });
});
