import { beforeAll, describe, expect, it } from 'vitest';
import { ballsSince, call, MAY_WRITE, newestBall, newFan, until, type Fan } from './client.js';

interface Entry {
  userId: string;
  rank: number;
  points: number;
}
const BUCKETS = ['0-5', '6-10', '11+'] as const;
const bucketOf = (runs: number) => (runs <= 5 ? 0 : runs <= 10 ? 1 : 2);

describe.runIf(MAY_WRITE)('POST /api/matches/:id/predictions', () => {
  let fan: Fan;
  const predict = (body: object, { token } = fan) =>
    call('POST', '/api/matches/demo/predictions', { body, token });
  /** An over that starts late enough for a test, and is sure to be bowled if possible. */
  const nextOver = () =>
    until(async () => {
      const { over, innings, ball, score } = await newestBall();
      const early = ball <= 4 && over <= 18 && score.wickets <= 8;
      return early && { innings, over: over + 1 };
    });
  beforeAll(async () => {
    fan = await newFan();
  });

  it('accepts one prediction per over, even when many arrive at once', async () => {
    const over = await nextOver();
    const replies = await Promise.all(BUCKETS.map((bucket) => predict({ ...over, bucket })));
    expect(replies.map(({ status }) => status).toSorted()).toEqual([201, 409, 409]);
  });

  it('is locked once the over has started', async () => {
    const { innings, over } = await newestBall();
    expect((await predict({ innings, over, bucket: '0-5' })).status).toBe(409);
  });

  it.each([{ bucket: '5-6' }, { over: 0 }, { over: 21 }, { innings: 3 }])(
    'refuses %j',
    async (wrong) => {
      const body = { innings: 1, over: 20, bucket: '0-5', ...wrong };
      expect((await predict(body)).status).toBe(400);
    },
  );

  it('gives 10 points for the right bucket and 3 for the one beside it', async () => {
    const fans = await Promise.all(BUCKETS.map(() => newFan()));
    const { over, innings, start, run } = await until(async () => {
      const next = await nextOver();
      const { seq, run: current } = await newestBall();
      const replies = await Promise.all(
        fans.map((one, index) => predict({ ...next, bucket: BUCKETS[index] }, one)),
      );
      return replies.every(({ status }) => status === 201) && { ...next, start: seq, run: current };
    });
    const board = await until(async () => {
      const { body } = await call<{ leaderboard: Entry[] }>(
        'GET',
        '/api/matches/demo/leaderboard?scope=run',
      );
      const points = fans.map(
        ({ user }) => body.leaderboard.find(({ userId }) => userId === user.id)?.points ?? 0,
      );
      return points.includes(10) && { points, all: body.leaderboard };
    });
    const bowled = (await ballsSince(start)).filter(
      (ball) => ball.run === run && ball.innings === innings && ball.over === over,
    );
    const right = bucketOf(bowled.reduce((sum, { runs }) => sum + runs, 0));
    const expected = BUCKETS.map((_, index) => [10, 3, 0][Math.abs(index - right)]);
    expect(board.points).toEqual(expected);
    const points = board.all.map((entry) => entry.points);
    expect(points).toEqual(points.toSorted((a, b) => b - a));
  });
});
