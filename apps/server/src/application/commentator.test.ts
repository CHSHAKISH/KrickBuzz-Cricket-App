import type { MatchMessage } from '@krikbuzz/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeBall } from '../../test/live-client.js';
import { eventually } from '../../test/eventually.js';
import { AiUnavailableError } from './ai/ports.js';
import { Commentator } from './commentator.js';

const wicket = (seq: number) => ({
  ...makeBall(seq),
  striker: 'Dhruv Cactuswala',
  bowler: 'Rudra Avalani',
  runs: 0,
  batRuns: 0,
  wicket: { kind: 'bowled', player: 'Dhruv Cactuswala', fielder: null } as const,
  score: { ...makeBall(seq).score, runs: 98, wickets: 4 },
});
const six = (seq: number) => ({ ...makeBall(seq), runs: 6, batRuns: 6 });

let line: string;
let watching: number;
let now: number;
let published: MatchMessage[];
const ask = vi.fn();
const save = vi.fn();
const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
let commentator: Commentator;

beforeEach(() => {
  vi.resetAllMocks();
  [line, watching, now, published] = ['Avalani hits the stumps! Cactuswala is gone.', 3, 0, []];
  ask.mockImplementation(() => Promise.resolve({ value: { line }, model: 'm' }));
  save.mockResolvedValue(true);
  commentator = new Commentator(
    { ask },
    { save },
    { publish: (message) => published.push(message) },
    () => watching,
    log,
    { wicketGapMs: 60_000, sixGapMs: 240_000, now: () => now },
  );
});
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('Commentator', () => {
  it('saves a line for a wicket and then sends it', async () => {
    commentator.onBall(wicket(7));
    expect(published).toEqual([]);
    await settled();

    expect(save).toHaveBeenCalledWith({ matchId: 'demo', seq: 7, text: line, model: 'm' });
    expect(published).toEqual([{ type: 'commentary', matchId: 'demo', seq: 7, text: line }]);
  });

  it('tells the AI only the facts of the ball', async () => {
    commentator.onBall(wicket(7));
    await settled();

    const [, question] = ask.mock.calls[0] as [string, { input: string }];
    expect(JSON.parse(question.input)).toEqual({
      facts: {
        event: 'bowled',
        batter: 'Cactuswala',
        bowler: 'Avalani',
        fielder: null,
        score: '98/4',
      },
      examples: [expect.any(String), expect.any(String), expect.any(String)],
    });
  });

  it.each([
    ['an invented number', 'Cactuswala is bowled for 33!'],
    ['a wrong score', 'Avalani strikes, and it is 98/5 now.'],
    ['an invented detail', 'A yorker from Avalani, and Cactuswala is gone!'],
    ['an unknown player', 'Avalani gets Cactuswala, and Kohli walks in.'],
  ])('keeps the ready-made line instead of %s', async (_name, text) => {
    line = text;
    commentator.onBall(wicket(7));
    await settled();

    expect(ask).toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    expect(published).toEqual([]);
  });

  it('accepts the right score', async () => {
    line = 'Avalani strikes! Cactuswala is out and it is 98/4.';
    commentator.onBall(wicket(7));
    await settled();
    expect(published).toHaveLength(1);
  });

  it('saves the free calls: only big moments, only with an audience, not too often', async () => {
    commentator.onBall(makeBall(1));
    watching = 0;
    commentator.onBall(wicket(2));
    expect(ask).not.toHaveBeenCalled();

    watching = 1;
    commentator.onBall(wicket(3));
    commentator.onBall(wicket(4));
    await settled();
    now = 59_000;
    commentator.onBall(wicket(5));
    expect(ask).toHaveBeenCalledTimes(1);
    now = 60_000;
    commentator.onBall(six(6));
    expect(ask).toHaveBeenCalledTimes(1);
    commentator.onBall(wicket(7));
    await settled();
    now = 300_000;
    commentator.onBall(six(8));
    expect(ask).toHaveBeenCalledTimes(3);
  });

  it('never disturbs the match when the AI or the database fails', async () => {
    ask.mockRejectedValueOnce(new AiUnavailableError('none left'));
    expect(() => {
      commentator.onBall(wicket(1));
    }).not.toThrow();
    await settled();
    expect(log.error).not.toHaveBeenCalled();

    now = 100_000;
    save.mockRejectedValueOnce(new Error('down'));
    commentator.onBall(wicket(2));
    await eventually(() => {
      expect(log.error).toHaveBeenCalledTimes(1);
    });
    now = 200_000;
    commentator.onBall(wicket(3));
    await settled();
    expect(published).toHaveLength(1);
  });
});
