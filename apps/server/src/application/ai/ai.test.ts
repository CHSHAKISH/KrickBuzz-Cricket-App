import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { Ai, type AiQuestion, type ModelSetup } from './ai.js';
import { AiModelError, AiUnavailableError, type AiModel } from './ports.js';

const question: AiQuestion<{ answer: string }> = {
  system: 'Be brief.',
  input: 'Who leads?',
  schema: z.object({ answer: z.string() }),
  maxTokens: 100,
  timeoutMs: 1_000,
};
const good = () => Promise.resolve('{"answer":"Asha"}');
const broken = () => Promise.reject(new AiModelError('HTTP 500'));

function fake(id: string, complete: AiModel['complete'], change: Partial<ModelSetup> = {}) {
  const call = vi.fn(complete);
  const setup: ModelSetup = {
    model: { id, complete: call },
    perMinute: 100,
    perDay: { ask: 100 },
    ...change,
  };
  return { call, setup };
}
function make(models: ModelSetup[], take = () => Promise.resolve(true)) {
  let now = 0;
  const warn = vi.fn();
  const log = { info: vi.fn(), warn, error: vi.fn() };
  const ai = new Ai(models, { take }, log, { attemptMs: 100, now: () => now });
  return { ai, log, wait: (ms: number) => (now += ms) };
}

describe('Ai', () => {
  it('uses the preferred model and passes on a JSON schema', async () => {
    const [first, second] = [fake('a', good), fake('b', good)];
    const { ai } = make([first.setup, second.setup]);

    expect(await ai.ask('ask', question)).toEqual({ value: { answer: 'Asha' }, model: 'a' });
    expect(second.call).not.toHaveBeenCalled();
    expect(first.call.mock.calls[0]?.[0]).toEqual({
      system: 'Be brief.',
      input: 'Who leads?',
      maxTokens: 100,
      schema: {
        type: 'object',
        properties: { answer: { type: 'string' } },
        required: ['answer'],
        additionalProperties: false,
      },
    });
  });

  it.each([
    ['fails', broken],
    ['answers with something else than JSON', () => Promise.resolve('Asha!')],
    ['answers in the wrong shape', () => Promise.resolve('{"name":"Asha"}')],
    [
      'never answers',
      (_: unknown, signal: AbortSignal) =>
        new Promise<string>((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            reject(signal.reason as Error);
          });
        }),
    ],
  ])('moves on to the next model when one %s', async (_name, complete) => {
    const { ai } = make([fake('a', complete).setup, fake('b', good).setup]);

    expect((await ai.ask('ask', question)).model).toBe('b');
  });

  it('gives up with one clear error, and never logs what a fan wrote', async () => {
    const leaky = () => Promise.resolve('secret words of a fan');
    const { ai, log } = make([fake('a', leaky).setup, fake('b', broken).setup]);

    await expect(ai.ask('ask', question)).rejects.toThrow(AiUnavailableError);
    expect(JSON.stringify(log.warn.mock.calls)).not.toContain('secret');
    await expect(make([]).ai.ask('ask', question)).rejects.toThrow(AiUnavailableError);
  });

  it('stops asking a model that keeps failing, then gives it one chance at a time', async () => {
    const [bad, backup] = [fake('a', broken), fake('b', good)];
    const { ai, wait } = make([bad.setup, backup.setup]);
    for (let i = 0; i < 5; i += 1) await ai.ask('ask', question);
    expect(bad.call).toHaveBeenCalledTimes(3);

    wait(60_000);
    await Promise.all([ai.ask('ask', question), ai.ask('ask', question)]);
    expect(bad.call).toHaveBeenCalledTimes(4);

    wait(60_000);
    bad.call.mockImplementation(good);
    expect((await ai.ask('ask', question)).model).toBe('a');
    expect((await ai.ask('ask', question)).model).toBe('a');
  });

  it('stays away for as long as the provider asks', async () => {
    const busy = fake('a', () => Promise.reject(new AiModelError('HTTP 429', 300_000)));
    const { ai, wait } = make([busy.setup, fake('b', good).setup]);
    await ai.ask('ask', question);
    wait(299_000);
    await ai.ask('ask', question);
    expect(busy.call).toHaveBeenCalledTimes(1);
    wait(1_000);
    await ai.ask('ask', question);
    expect(busy.call).toHaveBeenCalledTimes(2);
  });

  it('respects the limits per minute, per day and per purpose', async () => {
    const quick = fake('a', good, { perMinute: 2 });
    const { ai } = make([quick.setup, fake('b', good).setup]);
    const used = [];
    for (let i = 0; i < 3; i += 1) used.push((await ai.ask('ask', question)).model);
    expect(used).toEqual(['a', 'a', 'b']);
    await expect(ai.ask('summary', question)).rejects.toThrow(AiUnavailableError);

    const spent = make([fake('a', good).setup], () => Promise.resolve(false));
    await expect(spent.ai.ask('ask', question)).rejects.toThrow(AiUnavailableError);
  });

  it('treats a database problem as "no AI" instead of failing', async () => {
    const { ai, log } = make([fake('a', good).setup], () => Promise.reject(new Error('down')));

    await expect(ai.ask('ask', question)).rejects.toThrow(AiUnavailableError);
    expect(log.error).toHaveBeenCalled();
  });
});
