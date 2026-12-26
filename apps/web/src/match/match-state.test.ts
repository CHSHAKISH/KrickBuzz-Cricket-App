import { describe, expect, it } from 'vitest';
import { bowled, dot, FakeMatch, four } from '../../test/fake-match.js';
import { addBall, fromCurrentRun, resultOf, type MatchState } from './match-state.js';

function watching(server: FakeMatch): MatchState {
  return fromCurrentRun(server.current(), null);
}

describe('match state', () => {
  it('adds the next ball to the score, the batter and the list', () => {
    const server = new FakeMatch();
    server.bowlMany(8);
    const before = watching(server);

    const after = addBall(before, server.bowl(four));

    expect(after).toMatchObject({ lastSeq: 9, innings: [{ runs: 12, legalBalls: 9 }] });
    expect(after?.balls).toHaveLength(9);
    expect(before.balls).toHaveLength(8);
  });

  it('ignores a ball it already has', () => {
    const server = new FakeMatch();
    const [first] = server.bowlMany(3);
    const state = watching(server);

    expect(first && addBall(state, first)).toBe(state);
  });

  it('asks for a reload when a ball is missing', () => {
    const server = new FakeMatch();
    server.bowlMany(3);
    const state = watching(server);
    server.bowl();

    expect(addBall(state, server.bowl())).toBeNull();
  });

  it('asks for a reload instead of showing a score the server disagrees with', () => {
    const server = new FakeMatch();
    server.bowlMany(3);
    const state = watching(server);
    const ball = server.bowl();

    expect(addBall(state, { ...ball, score: { ...ball.score, runs: 99 } })).toBeNull();
  });

  it('remembers how the last run ended when a new one starts', () => {
    const server = new FakeMatch();
    server.bowlMany(120);
    server.bowlMany(10, bowled);
    const finished = watching(server);
    expect(resultOf(finished)).toBe('Reds won by 120 runs');

    const nextBall = server.bowl(dot);

    expect(addBall(finished, nextBall)).toBeNull();
    expect(fromCurrentRun(server.current(), finished)).toMatchObject({
      run: 2,
      previousResult: 'Reds won by 120 runs',
    });
  });
});
