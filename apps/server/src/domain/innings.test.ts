import { describe, expect, it } from 'vitest';
import type { Delivery } from './delivery.js';
import { applyDelivery, formatOvers, runRate, startInnings, type InningsState } from './innings.js';
import { matchResult } from './result.js';

const ORDER = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10', 'A11'];

const bat = (batRuns: number): Delivery => ({ batRuns, extra: null, wicket: null });
const extra = (kind: 'wide' | 'no_ball' | 'bye' | 'leg_bye', runs = 1, batRuns = 0): Delivery => ({
  batRuns,
  extra: { kind, runs },
  wicket: null,
});
const out = (kind: 'bowled' | 'caught' | 'lbw' | 'stumped' = 'bowled'): Delivery => ({
  batRuns: 0,
  extra: null,
  wicket: { kind, end: 'striker', fielder: null },
});
const runOut = (end: 'striker' | 'non_striker', batRuns = 0): Delivery => ({
  batRuns,
  extra: null,
  wicket: { kind: 'run_out', end, fielder: 'F' },
});

const start = (target: number | null = null) =>
  startInnings({
    number: target === null ? 1 : 2,
    battingTeam: 'a',
    bowlingTeam: 'b',
    battingOrder: ORDER,
    target,
  });

/** Plays balls in order, changing between bowlers at each over. */
function play(state: InningsState, deliveries: Delivery[]): InningsState {
  return deliveries.reduce((current, delivery) => {
    const over = Math.floor(current.legalBalls / 6);
    return applyDelivery(current, current.bowler ?? `B${over % 5}`, delivery).state;
  }, state);
}
const repeat = (delivery: Delivery, times: number) => Array.from({ length: times }, () => delivery);
const batter = (state: InningsState, name: string) => state.batters.find((b) => b.name === name);

describe('runs and strike', () => {
  it('credits the batter and rotates the strike on odd runs only', () => {
    const one = play(start(), [bat(1)]);
    expect([one.striker, one.nonStriker]).toEqual(['A2', 'A1']);

    const two = play(start(), [bat(2)]);
    expect(two.striker).toBe('A1');
    expect(batter(two, 'A1')).toMatchObject({ runs: 2, balls: 1 });
  });

  it('changes ends after six legal balls', () => {
    const state = play(start(), repeat(bat(0), 6));

    expect(state).toMatchObject({ striker: 'A2', bowler: null, previousBowler: 'B0' });
  });

  it('keeps the same batter on strike after a single off the last ball', () => {
    const state = play(start(), [...repeat(bat(0), 5), bat(1)]);

    expect(state.striker).toBe('A1');
  });

  it('counts fours and sixes', () => {
    expect(batter(play(start(), [bat(4), bat(6), bat(6)]), 'A1')).toMatchObject({
      runs: 16,
      fours: 1,
      sixes: 2,
    });
  });
});

describe('extras', () => {
  it('does not count a wide as a legal ball or a ball faced', () => {
    const state = play(start(), [extra('wide')]);

    expect(state).toMatchObject({ runs: 1, legalBalls: 0, extras: { wide: 1 } });
    expect(batter(state, 'A1')).toMatchObject({ balls: 0, runs: 0 });
    expect(state.bowlers[0]).toMatchObject({ runs: 1, legalBalls: 0 });
  });

  it('rotates the strike by the runs actually run on a wide', () => {
    expect(play(start(), [extra('wide', 1)]).striker).toBe('A1');
    expect(play(start(), [extra('wide', 2)]).striker).toBe('A2');
  });

  it('scores a no-ball as a penalty plus runs off the bat', () => {
    const state = play(start(), [extra('no_ball', 1, 4)]);

    expect(state).toMatchObject({ runs: 5, legalBalls: 0, extras: { no_ball: 1 }, freeHit: true });
    expect(batter(state, 'A1')).toMatchObject({ runs: 4, balls: 1, fours: 1 });
  });

  it('does not charge byes to the bowler or the batter', () => {
    const state = play(start(), [extra('leg_bye', 1), extra('bye', 4)]);

    expect(state).toMatchObject({ runs: 5, legalBalls: 2 });
    expect(state.bowlers[0]?.runs).toBe(0);
    expect(state.batters.every((b) => b.runs === 0)).toBe(true);
  });

  it('needs a seventh ball after a wide, numbered the same as the wide', () => {
    const before = play(start(), [...repeat(bat(0), 5)]);
    const wide = applyDelivery(before, 'B0', extra('wide'));
    const rebowled = applyDelivery(wide.state, 'B0', bat(0));

    expect([wide.over, wide.ball, wide.overCompleted]).toEqual([1, 6, false]);
    expect([rebowled.over, rebowled.ball, rebowled.overCompleted]).toEqual([1, 6, true]);
  });
});

describe('wickets', () => {
  it('brings the next batter in at the dismissed end', () => {
    const state = play(start(), [out('caught')]);

    expect(state).toMatchObject({ wickets: 1, striker: 'A3', nonStriker: 'A2' });
    expect(batter(state, 'A1')?.dismissal).toEqual({ kind: 'caught', bowler: 'B0', fielder: null });
    expect(state.bowlers[0]?.wickets).toBe(1);
  });

  it('does not credit a run-out to the bowler, and keeps completed runs', () => {
    const state = play(start(), [runOut('non_striker', 1)]);

    expect(state).toMatchObject({ runs: 1, wickets: 1, striker: 'A3', nonStriker: 'A1' });
    expect(state.bowlers[0]?.wickets).toBe(0);
  });

  it('records the fall of each wicket', () => {
    const state = play(start(), [bat(4), out()]);

    expect(state.fallOfWickets).toEqual([{ wicket: 1, runs: 4, legalBalls: 2, player: 'A1' }]);
  });

  it('allows only a run-out on a free hit, which survives a wide', () => {
    const freeHit = play(start(), [extra('no_ball'), extra('wide')]);

    expect(freeHit.freeHit).toBe(true);
    expect(() => play(freeHit, [out()])).toThrow(/run-out/);
    expect(play(freeHit, [runOut('striker')])).toMatchObject({ wickets: 1, freeHit: false });
  });
});

describe('bowlers', () => {
  it('records a maiden, but not when a wide was conceded', () => {
    expect(play(start(), repeat(bat(0), 6)).bowlers[0]?.maidens).toBe(1);
    expect(play(start(), [extra('wide'), ...repeat(bat(0), 6)]).bowlers[0]?.maidens).toBe(0);
    expect(play(start(), [extra('bye'), ...repeat(bat(0), 5)]).bowlers[0]?.maidens).toBe(1);
  });

  it('rejects a change during an over and two overs in a row', () => {
    expect(() => applyDelivery(play(start(), [bat(0)]), 'B1', bat(0))).toThrow(/during an over/);
    expect(() => applyDelivery(play(start(), repeat(bat(0), 6)), 'B0', bat(0))).toThrow(/in a row/);
  });

  it('allows no bowler more than four overs', () => {
    let state = start();
    for (let over = 0; over < 8; over += 1) {
      for (let i = 0; i < 6; i += 1) {
        state = applyDelivery(state, over % 2 === 0 ? 'X' : 'Y', bat(0)).state;
      }
    }

    expect(() => applyDelivery(state, 'X', bat(0))).toThrow(/no overs left/);
  });
});

describe('end of the innings', () => {
  it('ends after 120 legal balls, however many extras there were', () => {
    const state = play(start(), [...repeat(extra('wide'), 9), ...repeat(bat(0), 120)]);

    expect(state).toMatchObject({ legalBalls: 120, runs: 9, end: 'overs_complete' });
    expect(() => play(state, [bat(0)])).toThrow(/over/);
  });

  it('ends at ten wickets', () => {
    expect(play(start(), repeat(out(), 10))).toMatchObject({ wickets: 10, end: 'all_out' });
  });

  it('ends as soon as the target is reached, even by a wide', () => {
    expect(play(start(5), [bat(4)]).end).toBeNull();
    expect(play(start(5), [bat(4), extra('wide')]).end).toBe('target_reached');
  });
});

describe('derived numbers', () => {
  it('formats overs and computes run rate from balls, not from the decimal', () => {
    expect([0, 5, 6, 20, 120].map(formatOvers)).toEqual(['0.0', '0.5', '1.0', '3.2', '20.0']);
    expect(runRate(30, 20)).toBe(9);
    expect(runRate(0, 0)).toBe(0);
  });

  it('describes results', () => {
    const name = (id: string) => id.toUpperCase();
    const innings = (battingTeam: string, runs: number, wickets: number) =>
      ({ battingTeam, runs, wickets, end: 'overs_complete' }) as const;

    expect(matchResult(innings('a', 150, 5), innings('b', 151, 9), name)).toBe('B won by 1 wicket');
    expect(matchResult(innings('a', 150, 5), innings('b', 140, 9), name)).toBe('A won by 10 runs');
    expect(matchResult(innings('a', 150, 5), innings('b', 150, 9), name)).toBe('Match tied');
    expect(matchResult(innings('a', 150, 5), undefined, name)).toBeNull();
  });
});
