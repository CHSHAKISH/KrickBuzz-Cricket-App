import { chatHistorySchema, chatResponseSchema, type MatchMessage } from '@krikbuzz/shared';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../src/application/auth/auth-service.js';
import { Chat, type ChatOptions } from '../src/application/chat.js';
import { Moderator } from '../src/application/moderator.js';
import { Argon2PasswordHasher } from '../src/infrastructure/auth/argon2-hasher.js';
import { JwtTokenService } from '../src/infrastructure/auth/jwt-token-service.js';
import { PostgresChatRepository } from '../src/infrastructure/db/chat-repository.js';
import { PostgresMatchRepository } from '../src/infrastructure/db/match-repository.js';
import { migrate } from '../src/infrastructure/db/migrate.js';
import { PostgresUserRepository } from '../src/infrastructure/db/user-repository.js';
import { createLogger } from '../src/infrastructure/logger.js';
import { createApp } from '../src/interfaces/http/app.js';
import { chatRouter } from '../src/interfaces/http/chat.js';
import { createTestDatabase, type TestDatabase } from './database.js';

let db: TestDatabase;
let app: Express;
let auth: AuthService;
let messages: PostgresChatRepository;
let asha: { token: string; id: string };
let ravi: { token: string; id: string };
let published: MatchMessage[] = [];
const ai = { ask: vi.fn() };
const moderator = new Moderator(ai, createLogger('silent'));

function appWith(options: Partial<ChatOptions> = {}) {
  const matches = new PostgresMatchRepository(db.pool);
  const publisher = { publish: (message: MatchMessage) => published.push(message) };
  const chat = new Chat(matches, moderator, messages, publisher, {
    limit: 5,
    windowMs: 10_000,
    history: 50,
    ...options,
  });
  return createApp({ logger: createLogger('silent'), apiRouters: [chatRouter(auth, chat)] });
}
async function signup(name: string) {
  const email = `${name.toLowerCase()}@example.com`;
  const { token, user } = await auth.signup({ email, password: 'fan-password', name });
  return { token, id: user.id };
}
const send = (text: unknown, { token } = asha, to = app, matchId = 'demo') =>
  request(to)
    .post(`/api/matches/${matchId}/chat`)
    .set('Authorization', `Bearer ${token}`)
    .send({ text });
async function history(to = app) {
  const response = await request(to).get('/api/matches/demo/chat').expect(200);
  return chatHistorySchema.parse(response.body).messages;
}

beforeAll(async () => {
  db = await createTestDatabase();
  await migrate(db.pool);
  auth = new AuthService(
    new PostgresUserRepository(db.pool),
    new Argon2PasswordHasher({ memory: 64, passes: 1, parallelism: 1 }),
    new JwtTokenService('s'.repeat(32)),
  );
  messages = new PostgresChatRepository(db.pool);
  asha = await signup('Asha');
  ravi = await signup('Ravi');
  app = appWith();
});
afterAll(() => db.drop());
beforeEach(async () => {
  ai.ask.mockReset().mockResolvedValue({ value: { allowed: true }, model: 'm' });
  published = [];
  await db.pool.query('TRUNCATE chat_messages, chat_attempts');
});

describe('fan chat', () => {
  it('saves a message, sends it to every fan and shows it to those who come later', async () => {
    const response = await send('What a shot! 🏏').expect(201);
    const { message } = chatResponseSchema.parse(response.body);

    expect(message).toMatchObject({
      type: 'chat',
      matchId: 'demo',
      user: { id: asha.id, name: 'Asha' },
      text: 'What a shot! 🏏',
    });
    expect(published).toEqual([message]);
    expect(await history()).toEqual([message]);
  });

  it('never shows an email address', async () => {
    await send('Hello');
    expect(JSON.stringify([published, await history()])).not.toContain('@');
  });

  it('gives the newest messages, oldest first', async () => {
    for (const text of ['one', 'two', 'three']) await send(text).expect(201);
    const texts = (await history(appWith({ history: 2 }))).map(({ text }) => text);
    expect(texts).toEqual(['two', 'three']);
  });

  it('needs a login to write, but not to read', async () => {
    await request(app).post('/api/matches/demo/chat').send({ text: 'Hi' }).expect(401);
    expect(await history()).toEqual([]);
  });

  it('refuses the sixth message in ten seconds and says how long to wait', async () => {
    for (let count = 0; count < 5; count += 1) await send(`message ${count}`).expect(201);
    const refused = await send('one more').expect(429);

    expect(refused.body).toMatchObject({ error: { code: 'RATE_LIMITED' } });
    expect(Number(refused.headers['retry-after'])).toBeGreaterThanOrEqual(1);
    expect(Number(refused.headers['retry-after'])).toBeLessThanOrEqual(10);
    expect(published).toHaveLength(5);
    await send('Another fan can still write', ravi).expect(201);
  });

  it('allows exactly five of twenty messages sent at once to two servers', async () => {
    const other = appWith();
    const replies = await Promise.all(
      Array.from({ length: 20 }, (_, index) => send(`m${index}`, asha, index % 2 ? app : other)),
    );
    expect(replies.filter(({ status }) => status === 201)).toHaveLength(5);
    expect(replies.filter(({ status }) => status === 429)).toHaveLength(15);
    expect(await history()).toHaveLength(5);
  });

  it('allows more once the time is over, and refused tries do not make it longer', async () => {
    const quick = appWith({ limit: 1, windowMs: 400 });
    await send('first', asha, quick).expect(201);
    await send('too soon', asha, quick).expect(429);
    await new Promise((resolve) => setTimeout(resolve, 450));
    await send('second', asha, quick).expect(201);
  });

  it.each([undefined, 7, '', '   ', '\u200B\u202E', 'x'.repeat(201)])(
    'rejects %j without counting it',
    async (text) => {
      await send(text).expect(400);
      const { rowCount } = await db.pool.query('SELECT FROM chat_attempts');
      expect(rowCount).toBe(0);
    },
  );

  it('removes hidden characters and line breaks, but keeps Hindi and joined emoji', async () => {
    const response = await send('  Well\n\n play\u200Bed \u202E क्‍या शॉट 👨‍👩‍👧 ').expect(201);
    expect(chatResponseSchema.parse(response.body).message.text).toBe('Well played क्‍या शॉट 👨‍👩‍👧');
  });

  it('stores text exactly as text, so markup or SQL does nothing', async () => {
    const text = `<img src=x onerror=alert(1)>'); DROP TABLE users;--`;
    await send(text).expect(201);
    expect((await history())[0]?.text).toBe(text);
  });

  it('blocks abuse with 422 and neither saves nor sends it', async () => {
    const local = await send('you are a chutiya').expect(422);
    expect(local.body).toMatchObject({ error: { code: 'MESSAGE_BLOCKED' } });
    expect(ai.ask).not.toHaveBeenCalled();

    ai.ask.mockResolvedValue({ value: { allowed: false }, model: 'm' });
    await send('People like you should not exist').expect(422);
    expect(ai.ask).toHaveBeenCalledOnce();
    expect(published).toEqual([]);
    expect(await history()).toEqual([]);
  });

  it('counts blocked messages too, so nobody can keep trying words', async () => {
    for (let count = 0; count < 5; count += 1) await send('chutiya').expect(422);
    await send('chutiya').expect(429);
  });

  it('does not accept an abusive name at sign-up', async () => {
    await expect(signup('Chutiya')).rejects.toMatchObject({ code: 'NAME_BLOCKED' });
  });

  it('returns 404 for an unknown match', async () => {
    await send('Hi', asha, app, 'nothing').expect(404);
    await request(app).get('/api/matches/nothing/chat').expect(404);
  });

  it('cleans up all but the newest messages', async () => {
    for (const text of ['one', 'two', 'three']) await send(text).expect(201);
    expect(await messages.deleteOldMessages(2)).toBe(1);
    expect(await messages.deleteOldMessages(2)).toBe(0);
    expect((await history()).map(({ text }) => text)).toEqual(['two', 'three']);
  });
});
