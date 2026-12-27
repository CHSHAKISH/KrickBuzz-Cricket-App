import { Ai, type ModelSetup } from '../../application/ai/ai.js';
import type { AiBudget } from '../../application/ai/ports.js';
import type { Log } from '../../application/ports.js';
import type { Env } from '../../config/env.js';
import { GeminiModel } from './gemini-model.js';
import { GroqModel } from './groq-model.js';

type AiKeys = Pick<Env, 'GROQ_API_KEY' | 'GEMINI_API_KEY'>;

/**
 * The free allowances, checked on 27 December 2026: Groq gives 100 calls a day and 10 a
 * minute for each model. Each row adds up to 90 at most, leaving room for a restart at a
 * bad moment. Questions and chat come first, because a fan is waiting for them.
 */
export function modelSetups(env: AiKeys): ModelSetup[] {
  const { GROQ_API_KEY: groq, GEMINI_API_KEY: gemini } = env;
  const models: ModelSetup[] = [];
  if (groq !== undefined) {
    // Our tasks are short, so a little thinking is enough and keeps answers fast.
    const brief = { reasoning_effort: 'low' };
    models.push(
      {
        model: new GroqModel('openai/gpt-oss-120b', groq, brief),
        perMinute: 9,
        // The best writer of the three, so it gets the live commentary.
        perDay: { commentary: 45, ask: 30, summary: 15 },
      },
      {
        model: new GroqModel('qwen/qwen3.8-27b', groq),
        perMinute: 9,
        perDay: { moderation: 60, ask: 20, summary: 10 },
      },
      {
        model: new GroqModel('openai/gpt-oss-20b', groq, brief),
        perMinute: 9,
        perDay: { ask: 40, moderation: 25, summary: 15, commentary: 10 },
      },
    );
  }
  if (gemini !== undefined) {
    models.push({
      model: new GeminiModel('gemini-3.5-flash-lite', gemini),
      perMinute: 4,
      // Google shows 20 a day for a model we checked, so we assume no more here.
      perDay: { ask: 8, moderation: 6, summary: 4 },
    });
  }
  return models;
}

export function createAi(env: AiKeys, budget: AiBudget, log: Log): Ai {
  return new Ai(modelSetups(env), budget, log, { attemptMs: 6_000 });
}
