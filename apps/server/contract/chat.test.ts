import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, Feed, MAY_WRITE, newFan, until, type Fan } from './client.js';

describe.runIf(MAY_WRITE)('POST /api/matches/:id/chat', () => {
  let fan: Fan;
  let feed: Feed;
  const say = (text: string, { token } = fan) =>
    call('POST', '/api/matches/demo/chat', { body: { text }, token });
  beforeAll(async () => {
    feed = new Feed();
    [fan] = await Promise.all([newFan(), feed.opened()]);
  });
  afterAll(() => {
    feed.close();
  });

  it('reaches the other fans in realtime', async () => {
    const text = `What a six, over ${Date.now() % 1_000}!`;
    expect((await say(text)).status).toBe(201);
    await until(() => feed.messages.some((message) => message.text === text), 1_000);
  });

  it('blocks abuse with 422, and nobody sees it', async () => {
    const text = 'you are a bastard';
    expect((await say(text)).status).toBe(422);
    const { body } = await call('GET', '/api/matches/demo/chat');
    expect(JSON.stringify([body, feed.messages])).not.toContain(text);
  });

  it('allows 5 messages in 10 seconds and refuses the sixth with 429', async () => {
    const writer = await newFan();
    const statuses: number[] = [];
    for (let count = 1; count <= 6; count += 1) {
      statuses.push((await say(`Good run ${count}`, writer)).status);
    }
    expect(statuses).toEqual([201, 201, 201, 201, 201, 429]);
  });
});
