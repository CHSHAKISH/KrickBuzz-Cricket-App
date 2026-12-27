import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { Ai } from '../src/application/ai/ai.js';
import type { AiPurpose } from '../src/application/ai/ports.js';
import type { Log } from '../src/application/ports.js';
import { loadEnv } from '../src/config/env.js';
import { modelSetups } from '../src/infrastructure/ai/create-ai.js';

/** Null if the answer was right, or else what was wrong. */
export type Check<T> = (ai: Ai, log: Log, item: T) => Promise<string | null>;

/**
 * Tries a test set on the real AI models. Each model takes the next case when it is ready,
 * which uses few calls of each one. `--model <part of a name>` gives all cases to one model.
 */
export async function shareCases<T>(
  purpose: AiPurpose,
  cases: readonly T[],
  nameOf: (item: T) => string,
  check: Check<T>,
): Promise<void> {
  const { values } = parseArgs({ options: { model: { type: 'string', default: '' } } });
  const setups = modelSetups(loadEnv(process.env)).filter(
    ({ model, perDay }) => perDay[purpose] !== undefined && model.id.includes(values.model),
  );
  if (setups.length === 0) throw new Error('No AI model with a key matches.');

  const waiting = [...cases];
  let right = 0;
  await Promise.all(
    setups.map(async (setup) => {
      let failure: string | null;
      const log: Log = {
        info: () => undefined,
        warn: (details) => {
          failure = JSON.stringify(details);
        },
        error: (details) => {
          failure = JSON.stringify(details);
        },
      };
      const ai = new Ai([setup], { take: () => Promise.resolve(true) }, log, { attemptMs: 9_000 });
      for (let item = waiting.shift(); item !== undefined; item = waiting.shift()) {
        failure = null;
        // Within the free limits for calls and words a minute.
        const pause = sleep(60_000 / (setup.perMinute - 1));
        const start = performance.now();
        const problem = (await check(ai, log, item)) ?? failure;
        const time = `${Math.round(performance.now() - start)} ms`;
        if (problem === null) right += 1;
        console.log(problem === null ? 'ok   ' : 'WRONG', setup.model.id, time, '|', nameOf(item));
        if (problem !== null) console.log(`        → ${problem}`);
        if (waiting.length > 0) await pause;
      }
    }),
  );
  console.log(`${right} of ${cases.length} right`);
  process.exitCode = right === cases.length ? 0 : 1;
}
