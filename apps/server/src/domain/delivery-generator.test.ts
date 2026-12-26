import { describe, expect, it } from 'vitest';
import { chooseBowler, generateDelivery, type Random } from './delivery-generator.js';
import { applyDelivery, startInnings, type InningsState } from '@krikbuzz/shared/cricket';
import { fixtureFor } from './teams.js';

/** Repeatable random numbers (mulberry32), so a failure can be reproduced. */
function seeded(seed: number): Random {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function simulateInnings(run: number, random: Random, target: number | null): InningsState {
  const { battingFirst, bowlingFirst } = fixtureFor(run);
  let state = startInnings({
    number: target === null ? 1 : 2,
    battingTeam: battingFirst.id,
    bowlingTeam: bowlingFirst.id,
    battingOrder: battingFirst.players,
    target,
  });
  while (!state.end) {
    const bowler = chooseBowler(state, bowlingFirst, random);
    state = applyDelivery(state, bowler, generateDelivery(state, bowlingFirst, random)).state;
  }
  return state;
}

describe('generated innings', () => {
  const random = seeded(2026);
  const first = Array.from({ length: 400 }, (_, i) => simulateInnings(i + 1, random, null));
  const average = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

  it('always obeys the rules and finishes', () => {
    // applyDelivery throws on any impossible ball, so reaching an end proves it.
    expect(first.every(({ end }) => end !== null)).toBe(true);
  });

  it('looks like T20 cricket', () => {
    const runs = average(first.map((innings) => innings.runs));
    const wickets = average(first.map((innings) => innings.wickets));

    expect(runs).toBeGreaterThan(140);
    expect(runs).toBeLessThan(185);
    expect(wickets).toBeGreaterThan(4.5);
    expect(wickets).toBeLessThan(8);
  });

  it('gives chasing teams a fair chance', () => {
    const wins = first.filter(
      ({ runs }, i) => simulateInnings(i + 1, random, runs + 1).end === 'target_reached',
    ).length;

    expect(wins / first.length).toBeGreaterThan(0.3);
    expect(wins / first.length).toBeLessThan(0.7);
  });
});

describe('fixtureFor', () => {
  it('is repeatable, and never pairs a team with itself', () => {
    for (let run = 1; run <= 12; run += 1) {
      const fixture = fixtureFor(run);
      expect(fixtureFor(run)).toEqual(fixture);
      expect(fixture.battingFirst.id).not.toBe(fixture.bowlingFirst.id);
    }
  });
});
