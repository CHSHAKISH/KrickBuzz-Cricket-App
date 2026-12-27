/**
 * Asks every configured AI model one small question, to see that the keys and models
 * work. Uses one call of each model's daily allowance: npm run check-ai
 */
import { z } from 'zod';
import type { AiPurpose } from '../src/application/ai/ports.js';
import { loadEnv } from '../src/config/env.js';
import { createAi } from '../src/infrastructure/ai/create-ai.js';

const env = loadEnv(process.env);
const tried = new Set<string>();
const log = {
  info: () => undefined,
  warn: (details: object) => {
    console.log('failed', details);
  },
  error: () => undefined,
};
/** Allows each model once, so every question goes to the next one. */
const budget = {
  take: (_purpose: AiPurpose, model: string) =>
    Promise.resolve(!tried.has(model) && Boolean(tried.add(model))),
};
const ai = createAi(env, budget, log);

for (;;) {
  const before = tried.size;
  const start = performance.now();
  try {
    const { value, model } = await ai.ask('ask', {
      system: 'Answer the question using only the facts given.',
      input: JSON.stringify({ facts: { topScorer: 'Asha', runs: 33 }, question: 'Who leads?' }),
      schema: z.object({ answer: z.string() }),
      maxTokens: 500,
      timeoutMs: 20_000,
    });
    console.log('works ', model, `${Math.round(performance.now() - start)} ms`, value);
  } catch {
    if (tried.size === before) break;
  }
}
console.log(`${tried.size} models tried`);
