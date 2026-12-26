import type { Ball } from '@krikbuzz/shared';
import { describe, expect, it } from 'vitest';
import { bowled, dot, FakeMatch, four, single, six, wide } from '../../test/fake-match.js';
import { outcome, shortMark, spokenBall, toneOf } from './describe.js';

const bowl = (delivery: Parameters<FakeMatch['bowl']>[0]): Ball => new FakeMatch().bowl(delivery);
const extra = (kind: 'no_ball' | 'bye' | 'leg_bye' | 'wide', runs: number, batRuns = 0) =>
  bowl({ batRuns, extra: { kind, runs }, wicket: null });
const wicket = (kind: 'caught' | 'stumped' | 'run_out' | 'lbw', batRuns = 0) =>
  bowl({ batRuns, extra: null, wicket: { kind, end: 'striker', fielder: 'Ravi Kumar' } });

describe('ball descriptions', () => {
  it.each([
    ['a dot ball', bowl(dot), '•', 'dot', 'No run'],
    ['a single', bowl(single), '1', 'runs', '1 run'],
    ['a four', bowl(four), '4', 'four', 'Four'],
    ['a six', bowl(six), '6', 'six', 'Six'],
    ['a wide', bowl(wide), '1wd', 'extra', 'Wide'],
    ['a wide that ran away', extra('wide', 5), '5wd', 'extra', 'Wide, 5 runs'],
    ['a no-ball', extra('no_ball', 1), '1nb', 'extra', 'No-ball'],
    [
      'a no-ball hit for four',
      extra('no_ball', 1, 4),
      '5nb',
      'four',
      'No-ball, 4 runs off the bat',
    ],
    ['byes', extra('bye', 2), '2b', 'extra', '2 byes'],
    ['a leg bye', extra('leg_bye', 1), '1lb', 'extra', '1 leg bye'],
    ['bowled', bowl(bowled), 'W', 'wicket', 'Player1 is out, bowled'],
    ['caught', wicket('caught'), 'W', 'wicket', 'Player1 is out, caught by Kumar'],
    ['lbw', wicket('lbw'), 'W', 'wicket', 'Player1 is out, leg before wicket'],
    ['a run-out', wicket('run_out', 1), 'W+1', 'wicket', '1 run. Player1 is out, run out by Kumar'],
  ])('%s', (_name, ball, mark, tone, words) => {
    expect([shortMark(ball), toneOf(ball), outcome(ball)]).toEqual([mark, tone, words]);
  });

  it('reads well aloud', () => {
    expect(spokenBall(bowl(four))).toBe('Player11 to Player1. Four.');
  });
});
