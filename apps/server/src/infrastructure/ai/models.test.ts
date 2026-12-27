import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { AiModel } from '../../application/ai/ports.js';
import { createAi } from './create-ai.js';
import { GeminiModel } from './gemini-model.js';
import { GroqModel } from './groq-model.js';

const KEY = 'k'.repeat(24);
const request = { system: 'S', input: 'I', schema: { type: 'object' }, maxTokens: 50 };
const server = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
vi.stubGlobal('fetch', server);
afterEach(() => server.mockReset());

const groqAnswer = { choices: [{ message: { content: '{"a":1}' } }] };
const geminiAnswer = { candidates: [{ content: { parts: [{ text: '{"a"' }, { text: ':1}' }] } }] };

describe.each<[string, AiModel, object]>([
  ['GroqModel', new GroqModel('g/model', KEY, { reasoning_effort: 'low' }), groqAnswer],
  ['GeminiModel', new GeminiModel('gem-model', KEY), geminiAnswer],
])('%s', (_name, model, answer) => {
  const call = () => model.complete(request, new AbortController().signal);

  it('returns the text and sends the key only in a header', async () => {
    server.mockResolvedValue(Response.json(answer));

    expect(await call()).toBe('{"a":1}');
    const [url, init] = server.mock.calls[0] ?? [];
    expect(url).not.toContain(KEY);
    expect(init?.body).not.toContain(KEY);
    expect(JSON.stringify(init?.headers)).toContain(KEY);
  });

  it.each([
    [429, { 'retry-after': '30' }, 30_000],
    [429, {}, 60_000],
    [401, {}, 600_000],
    [403, {}, 600_000],
    [500, {}, undefined],
  ])('turns HTTP %i with %j into a pause of %s ms', async (status, headers, pauseMs) => {
    server.mockResolvedValue(new Response(`bad key ${KEY}`, { status, headers }));

    const error = await call().catch((err: unknown) => err);
    expect(error).toMatchObject({ name: 'AiModelError', message: `HTTP ${status}` });
    expect((error as { pauseMs?: number }).pauseMs).toBe(pauseMs);
  });

  it.each([{}, { choices: [] }, { candidates: [{ finishReason: 'SAFETY' }] }])(
    'treats %j as an empty answer',
    async (body) => {
      server.mockResolvedValue(Response.json(body));

      await expect(call()).rejects.toThrow('empty answer');
    },
  );
});

describe('createAi', () => {
  it('works without any keys, and then never calls anyone', async () => {
    const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    const take = vi.fn();
    const ai = createAi({ GROQ_API_KEY: undefined, GEMINI_API_KEY: undefined }, { take }, log);
    const question = { ...request, schema: z.object({}), timeoutMs: 100 };

    await expect(ai.ask('ask', question)).rejects.toThrow('No AI model');
    expect(server).not.toHaveBeenCalled();
  });
});
