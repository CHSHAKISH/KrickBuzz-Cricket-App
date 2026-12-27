import { afterEach, describe, expect, it } from 'vitest';
import { ballsSince, call, Feed, newestBall, until, type Ball } from './client.js';

const feeds: Feed[] = [];
async function follow(since?: number): Promise<Feed> {
  const feed = new Feed(since);
  feeds.push(feed);
  await feed.opened();
  return feed;
}
afterEach(() => {
  for (const feed of feeds.splice(0)) feed.close();
});
const seqs = (balls: Ball[]) => balls.map(({ seq }) => seq);
const countFrom = (first: number, length: number) =>
  Array.from({ length }, (_, index) => first + index);

describe('health and matches', () => {
  it('GET /api/health answers { "status": "ok" }', async () => {
    const { status, body } = await call('GET', '/api/health');
    expect([status, body]).toEqual([200, { status: 'ok' }]);
  });

  it('GET /api/matches has the demo match', async () => {
    const { status, body } = await call<{ matches: { id: string }[] }>('GET', '/api/matches');
    expect(status).toBe(200);
    expect(body.matches.map(({ id }) => id)).toContain('demo');
  });

  it('answers 404 for a match that does not exist', async () => {
    expect((await call('GET', '/api/matches/nothing/balls?since=0')).status).toBe(404);
  });
});

describe('GET /api/matches/:id/balls?since=', () => {
  it('gives every ball after `since`, in order and without holes', async () => {
    const { seq } = await newestBall();
    // A server that has only just started has fewer balls.
    const since = Math.max(0, seq - 30);
    const balls = await ballsSince(since);
    expect(seqs(balls)).toEqual(countFrom(since + 1, balls.length));
    expect(balls.length).toBeGreaterThanOrEqual(seq - since);
    expect(balls.every(({ type, commentary }) => type === 'ball' && commentary !== '')).toBe(true);
  });

  it('keeps the score right to the ball: runs, wickets, legal balls, overs, run rate', async () => {
    const { body } = await call<{ balls: Ball[] }>('GET', '/api/matches/demo/current');
    let innings = 0;
    let [runs, wickets, legal] = [0, 0, 0];
    for (const ball of body.balls) {
      if (ball.innings !== innings) [innings, runs, wickets, legal] = [ball.innings, 0, 0, 0];
      runs += ball.runs;
      if (ball.wicket) wickets += 1;
      if (ball.legal) legal += 1;
      const overs = `${Math.floor(legal / 6)}.${legal % 6}`;
      expect(ball.score).toMatchObject({ runs, wickets, legalBalls: legal, overs });
      const rate = legal === 0 ? 0 : (runs * 6) / legal;
      expect(ball.score.runRate).toBeCloseTo(rate, 1);
    }
  });
});

describe('WebSocket /ws?matchId=&since=', () => {
  it('sends every new ball to every fan, at least one every 3 seconds', async () => {
    const [one, two] = await Promise.all([follow(), follow()]);
    await until(() => one.balls.length >= 6 && two.balls.length >= 6);
    const first = Math.max(one.balls[0]?.seq ?? 0, two.balls[0]?.seq ?? 0);
    const from = (feed: Feed) => seqs(feed.balls.filter(({ seq }) => seq >= first)).slice(0, 5);
    expect(from(one)).toEqual(countFrom(first, 5));
    expect(from(two)).toEqual(from(one));

    const times = one.balls.map(({ at }) => Date.parse(at));
    const waits = times.slice(1).map((time, index) => time - (times[index] ?? 0));
    expect(Math.max(...waits)).toBeLessThanOrEqual(3_000);
  });

  it('gives a fan who comes back every missed ball, in order, before the live ones', async () => {
    const { seq } = await newestBall();
    const since = Math.max(0, seq - 25);
    const feed = await follow(since);
    await until(() => (feed.balls.at(-1)?.seq ?? 0) >= seq + 2);
    expect(seqs(feed.balls)).toEqual(countFrom(since + 1, feed.balls.length));

    const saved = await ballsSince(since);
    const facts = ({ seq: number, runs, score }: Ball) => ({ number, runs, score });
    const missed = seq - since;
    expect(feed.balls.slice(0, missed).map(facts)).toEqual(saved.slice(0, missed).map(facts));
  });
});

describe('POST /api/matches/:id/ask', () => {
  const ask = (question: string) =>
    call<{ answer: string }>('POST', '/api/matches/demo/ask', { body: { question } });

  it('names the real top scorer, with the real number of runs', async () => {
    /** Worked out here from the balls, so a made-up number cannot pass. */
    const topScores = async () => {
      const { body } = await call<{ balls: Ball[] }>('GET', '/api/matches/demo/current');
      const runs = new Map<string, number>();
      for (const { striker, batRuns } of body.balls) {
        runs.set(striker, (runs.get(striker) ?? 0) + batRuns);
      }
      const best = Math.max(...runs.values());
      return [...runs].filter(([, value]) => value === best);
    };
    // The match goes on while we ask, so both the score before and after is right.
    const before = await topScores();
    const { status, body } = await ask('Who is the top scorer?');
    const possible = [...before, ...(await topScores())];
    expect(status).toBe(200);
    expect(
      possible.some(
        ([name, runs]) => body.answer.includes(name) && body.answer.includes(`${runs}`),
      ),
      `${body.answer} should be one of ${JSON.stringify(possible)}`,
    ).toBe(true);
  });

  it('refuses what the data cannot answer, without inventing a number', async () => {
    const { status, body } = await ask('How many people are in the stadium?');
    expect(status).toBe(200);
    expect(body.answer).not.toMatch(/\d/);
  });
});
