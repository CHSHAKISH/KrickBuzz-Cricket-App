import { describe, expect, it } from 'vitest';
import { bowled, FakeMatch, single, six, wide } from '../../test/fake-match.js';
import { fromCurrentRun } from '../match/match-state.js';
import { ballsUntilLock, isFinished, nextOver, type OverId } from './next-over.js';

const state = (server: FakeMatch) => fromCurrentRun(server.current(), null);
const over = (innings: 1 | 2, number: number, run = 1): OverId => ({ run, innings, over: number });

describe('nextOver', () => {
  it('is the over after the one being bowled', () => {
    const server = new FakeMatch();
    expect(nextOver(state(server))).toEqual(over(1, 1));
    server.bowl(wide);
    expect(nextOver(state(server))).toEqual(over(1, 2));
    server.bowlMany(6);
    expect(nextOver(state(server))).toEqual(over(1, 2));
    server.bowl();
    expect(nextOver(state(server))).toEqual(over(1, 3));
  });

  it('moves to the other innings during the last over, and then to the next match', () => {
    const server = new FakeMatch();
    server.bowlMany(115);
    expect(nextOver(state(server))).toEqual(over(2, 1));
    server.bowlMany(5 + 115);
    expect(nextOver(state(server))).toEqual(over(1, 1, 2));
  });

  it('follows an innings that ends early', () => {
    const server = new FakeMatch();
    server.bowlMany(10, bowled);
    expect(nextOver(state(server))).toEqual(over(2, 1));
    server.bowl(six);
    expect(nextOver(state(server))).toEqual(over(1, 1, 2));
  });
});

it('counts legal balls until the next over', () => {
  const server = new FakeMatch();
  server.bowlMany(4);
  expect(ballsUntilLock(state(server))).toBe(2);
  server.bowl(wide);
  expect(ballsUntilLock(state(server))).toBe(2);
  server.bowlMany(2, single);
  expect(ballsUntilLock(state(server))).toBe(0);
});

it('knows when an over can have a result, even one that was never bowled', () => {
  const server = new FakeMatch();
  server.bowlMany(5);
  expect(isFinished(over(1, 1), state(server))).toBe(false);
  server.bowl();
  expect(isFinished(over(1, 1), state(server))).toBe(true);
  expect(isFinished(over(1, 2), state(server))).toBe(false);

  server.bowlMany(10, bowled);
  expect(isFinished(over(1, 9), state(server))).toBe(true);
  expect(isFinished(over(2, 1), state(server))).toBe(false);
  expect(isFinished(over(1, 1, 2), state(server))).toBe(false);
});
