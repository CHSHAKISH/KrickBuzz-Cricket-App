import { answerSchema } from '@krikbuzz/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AiUnavailableError } from '../src/application/ai/ports.js';
import { AskMatch } from '../src/application/ask-match.js';
import { AppError } from '../src/application/errors.js';
import { RateLimiter } from '../src/application/rate-limiter.js';
import { lookup, type Lookup } from '../src/domain/ask/lookup.js';
import { createLogger } from '../src/infrastructure/logger.js';
import { createApp } from '../src/interfaces/http/app.js';
import { askRouter } from '../src/interfaces/http/ask.js';
import { playScript, scriptedQueries } from './scripted-match.js';

const TOP = 'Kiran Saltwala is the top scorer in this match with 17 runs from 7 balls.';
const SCORE = 'Desert Falcons are 17/1 after 1.5 of 20 overs.';

const ai = { ask: vi.fn() };
const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
const choose = (lookups: readonly Lookup[], complete = true) =>
  ai.ask.mockResolvedValue({ value: { lookups, complete }, model: 'm' });

function appWith(matches = scriptedQueries(), limit = 100) {
  const ask = new AskMatch(ai, matches, log);
  return createApp({
    logger: createLogger('silent'),
    apiRouters: [askRouter(ask, new RateLimiter({ limit, windowMs: 60_000 }))],
  });
}
let app = appWith();
beforeEach(() => {
  vi.resetAllMocks();
  app = appWith();
});

const post = (body: object, to = app, matchId = 'demo') =>
  request(to).post(`/api/matches/${matchId}/ask`).send(body);
async function ask(question: string, to = app) {
  return answerSchema.parse((await post({ question }, to).expect(200)).body);
}

describe('POST /api/matches/:id/ask', () => {
  it('answers from the saved balls with what the AI chose to look up', async () => {
    choose([lookup('top_scorer')]);
    expect(await ask('Who leads the batting?')).toEqual({ answer: TOP, answered: true });
  });

  it('gives the AI the question and the names, but no score it could repeat', async () => {
    choose([lookup('score')]);
    await ask('How are they doing?');
    const [purpose, { input }] = ai.ask.mock.calls[0] as [string, { input: string }];
    expect(purpose).toBe('ask');
    expect(input).toContain('Kiran Saltwala');
    expect(input).toContain('How are they doing?');
    expect(input).not.toMatch(/\d/);
  });

  it('joins several answers, and says when a part is missing', async () => {
    choose([lookup('top_scorer'), lookup('score')]);
    expect((await ask('Top scorer and score?')).answer).toBe(`${TOP} ${SCORE}`);
    choose([lookup('score')], false);
    expect((await ask('Score and weather?')).answer).toBe(
      `${SCORE} The rest of your question is not in the data of this match.`,
    );
  });

  it('says each sentence only once', async () => {
    choose([lookup('match_state'), lookup('run_rate'), lookup('score')]);
    expect((await ask('How is it going?')).answer.split(SCORE)).toHaveLength(2);
  });

  it('uses three lookups at most', async () => {
    choose([lookup('score'), lookup('teams'), lookup('squad'), lookup('top_scorer')]);
    expect((await ask('Tell me everything')).answer).not.toContain(TOP);
  });

  it('refuses when the data has no answer', async () => {
    choose([], false);
    const { answer, answered } = await ask('Who will win?');
    expect(answered).toBe(false);
    expect(answer).toMatch(/^I can only answer from the saved data/);
  });

  it('refuses a player the AI made up', async () => {
    choose([lookup('player', { player: 'Bob Example' })]);
    const { answer, answered } = await ask('How is Bob doing?');
    expect(answered).toBe(false);
    expect(answer).not.toContain('Bob');
  });

  it('answers a simple question even if the AI refuses it', async () => {
    choose([], false);
    expect(await ask('Who is the top scorer?')).toEqual({ answer: TOP, answered: true });
  });

  it('still answers common questions while no AI is available', async () => {
    ai.ask.mockRejectedValue(new AiUnavailableError('none'));
    expect(await ask('Who is the top scorer?')).toEqual({ answer: TOP, answered: true });
    const { answer, answered } = await ask('Did the opening pair do well?');
    expect(answered).toBe(false);
    expect(answer).toMatch(/^I could not work out that question/);
  });

  it('remembers what a question means, but always reads the match again', async () => {
    choose([lookup('score')]);
    const balls = playScript();
    const before = scriptedQueries(balls.slice(0, -1));
    const currentRun = vi.fn(before.currentRun);
    const to = appWith({ get: before.get, currentRun });
    const first = await ask('What is the score?', to);
    currentRun.mockImplementation(scriptedQueries(balls).currentRun);
    const second = await ask('what is the SCORE', to);

    expect(ai.ask).toHaveBeenCalledOnce();
    expect(first.answer).toBe('Desert Falcons are 17/1 after 1.4 of 20 overs.');
    expect(second.answer).toBe(SCORE);
  });

  it('never writes the question to the log', async () => {
    choose([lookup('score')]);
    await ask('My phone number is private, what is the score?');
    expect(JSON.stringify(log.info.mock.calls)).not.toContain('private');
  });

  it.each([
    {},
    { question: '' },
    { question: '   ' },
    { question: 7 },
    { question: 'x'.repeat(201) },
  ])('rejects %o', async (body) => {
    await post(body).expect(400);
    expect(ai.ask).not.toHaveBeenCalled();
  });

  it('limits how often one address can ask', async () => {
    choose([lookup('score')]);
    const strict = appWith(scriptedQueries(), 2);
    await post({ question: 'Score?' }, strict).expect(200);
    await post({ question: 'Score?' }, strict).expect(200);
    const refused = await post({ question: 'Score?' }, strict).expect(429);
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('returns 404 for an unknown match', async () => {
    const missing = () => Promise.reject(new AppError('not_found', 'MATCH_NOT_FOUND', 'No match.'));
    await post({ question: 'Score?' }, appWith({ ...scriptedQueries(), get: missing })).expect(404);
  });
});
