/**
 * Asks the real AI models every question of the test set and compares each answer with
 * the right one: npm run eval-ask [-- --model <part of a name>]
 * Without --model the questions are shared out, which uses few calls of each model.
 */
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { AskMatch } from '../src/application/ask-match.js';
import { Ai } from '../src/application/ai/ai.js';
import { loadEnv } from '../src/config/env.js';
import { answerLookup } from '../src/domain/ask/answer.js';
import { modelSetups } from '../src/infrastructure/ai/create-ai.js';
import { ANSWERABLE, TRICKS, UNANSWERABLE, type AskCase } from '../test/ask-questions.js';
import { scriptedFacts, scriptedQueries } from '../test/scripted-match.js';

const { values } = parseArgs({ options: { model: { type: 'string', default: '' } } });
const setups = modelSetups(loadEnv(process.env)).filter(
  ({ model, perDay }) => perDay.ask !== undefined && model.id.includes(values.model),
);
if (setups.length === 0) throw new Error('No AI model with a key matches.');

const cases = [...ANSWERABLE, ...UNANSWERABLE, ...TRICKS];
const facts = scriptedFacts();
const silent = { info: () => undefined, error: () => undefined };
let right = 0;

async function check(
  ask: AskMatch,
  id: string,
  { question, expect }: AskCase,
  failed: () => boolean,
) {
  const start = performance.now();
  const { answer, answered } = await ask.answer('demo', question);
  const time = `${Math.round(performance.now() - start)} ms`;
  const ok =
    !failed() &&
    (expect.length === 0
      ? !answered
      : expect.every((lookup) => answer.includes(answerLookup(lookup, facts) ?? '?')));
  if (ok) right += 1;
  console.log(ok ? 'ok   ' : 'WRONG', id, time, '|', question, ok ? '' : `\n        → ${answer}`);
}

/** Every model takes the next question when it is ready, so slow ones do less. */
const waiting = [...cases];
await Promise.all(
  setups.map(async (setup) => {
    let failures = 0;
    const log = {
      ...silent,
      warn: (details: object) => {
        failures += 1;
        console.log(details);
      },
    };
    const ai = new Ai([setup], { take: () => Promise.resolve(true) }, log, { attemptMs: 9_000 });
    const ask = new AskMatch(ai, scriptedQueries(), log);
    for (let item = waiting.shift(); item; item = waiting.shift()) {
      const before = failures;
      // Within the free limits for calls and words a minute.
      const pause = sleep(60_000 / (setup.perMinute - 1));
      await check(ask, setup.model.id, item, () => failures > before);
      if (waiting.length > 0) await pause;
    }
  }),
);
console.log(`${right} of ${cases.length} right`);
process.exitCode = right === cases.length ? 0 : 1;
