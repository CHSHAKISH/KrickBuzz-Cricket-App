import type { NewBall } from '../src/application/ports.js';

/** A four off the first ball; tests change what matters to them. */
export const newBall = (change: Partial<NewBall> = {}): NewBall => ({
  matchId: 'demo',
  run: 1,
  innings: 1,
  over: 1,
  ball: 1,
  striker: 'A1',
  nonStriker: 'A2',
  bowler: 'B1',
  batRuns: 4,
  extra: null,
  wicket: null,
  scoreRuns: 4,
  scoreWickets: 0,
  scoreLegalBalls: 1,
  target: null,
  battingTeam: 'a',
  bowlingTeam: 'b',
  end: null,
  ...change,
});
