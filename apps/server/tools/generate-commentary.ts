/**
 * Lets the AI write the commentary lines, keeps only those that pass the checker, and
 * saves them as code to be read and committed: npm run generate-commentary
 */
import { writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { Ai } from '../src/application/ai/ai.js';
import { AiUnavailableError } from '../src/application/ai/ports.js';
import { loadEnv } from '../src/config/env.js';
import { problemWithLine } from '../src/domain/commentary/check-line.js';
import { blanksFor, SITUATIONS, type Situation } from '../src/domain/commentary/situation.js';
import { GroqModel } from '../src/infrastructure/ai/groq-model.js';

const WANTED = 24;
const MAX_ROUNDS = 5;
const TARGET = fileURLToPath(new URL('../src/domain/commentary/lines.ts', import.meta.url));

const MEANING: Record<Situation, string> = {
  dot: 'no run was scored',
  single: 'the batter ran one run',
  two: 'the batters ran two runs',
  three: 'the batters ran three runs',
  four: 'the batter hit a four',
  six: 'the batter hit a six',
  wide: 'the bowler bowled a wide, so the batting side gets an extra',
  no_ball: 'the bowler bowled a no-ball, so the batting side gets an extra',
  bye: 'the batters took byes: runs without the bat touching the ball',
  leg_bye: 'the batters took leg byes: runs off the body, not the bat',
  bowled: 'the batter is out, bowled by the bowler',
  caught: 'the batter is out, caught by the fielder off the bowler',
  caught_and_bowled: 'the batter is out, caught by the bowler, who also bowled the ball',
  lbw: 'the batter is out, leg before wicket to the bowler',
  run_out: 'the batter is out, run out by the fielder. The bowler gets no credit',
  stumped: 'the batter is out, stumped by the fielder off the bowler',
};

const SYSTEM = `You write one-line live cricket commentary for a mobile app: warm, vivid, plain English.
Each line will be reused for many different balls, so it may state only the event you are given.
Rules for every line:
- Between 20 and 100 characters, ending with . or !
- Use the blanks you are given exactly as written, such as {batter}. Use at least one in each line.
- No digits and no other numbers. No names, teams or places.
- Never mention where the ball went, field positions, the shot, the kind or speed of delivery,
  edges, the umpire, the crowd, the score, milestones, or anything before or after this ball.
- Never "he", "she", "his" or "her". Extras count for the team, never for the batter.
- No "again", "another", "finally" or "yet". No quotation marks, dashes or emoji.
- Make the lines clearly different from each other in wording and rhythm.`;

const env = loadEnv(process.env);
const key = env.GROQ_API_KEY;
if (key === undefined) throw new Error('Set GROQ_API_KEY in .env first.');
const log = { info: () => undefined, warn: console.log, error: console.log };
const ai = new Ai(
  [
    {
      model: new GroqModel('openai/gpt-oss-120b', key, { reasoning_effort: 'low' }),
      perMinute: 4,
      perDay: { commentary: 1_000 },
    },
    { model: new GroqModel('qwen/qwen3.8-27b', key), perMinute: 4, perDay: { commentary: 1_000 } },
  ],
  { take: () => Promise.resolve(true) },
  log,
  { attemptMs: 30_000 },
);

async function write(situation: Situation): Promise<string[]> {
  const kept = new Map<string, string>();
  for (let round = 0; round < MAX_ROUNDS && kept.size < WANTED; round += 1) {
    const input = JSON.stringify({
      event: MEANING[situation],
      blanks: blanksFor(situation).map((name) => `{${name}}`),
      howMany: 30,
      alreadyWritten: [...kept.values()],
    });
    try {
      const { value } = await ai.ask('commentary', {
        system: SYSTEM,
        input,
        schema: z.object({ lines: z.array(z.string()) }),
        maxTokens: 3_000,
        timeoutMs: 60_000,
      });
      for (const raw of value.lines) {
        const line = raw.trim().replaceAll('’', "'");
        const problem = problemWithLine(line, situation);
        if (problem === null) kept.set(line.toLowerCase(), line);
        else console.log(`  - ${situation}: ${problem} | ${line}`);
      }
    } catch (err) {
      if (!(err instanceof AiUnavailableError)) throw err;
      round -= 1;
      await delay(10_000);
    }
  }
  console.log(`${situation}: ${kept.size} lines`);
  return [...kept.values()].slice(0, WANTED);
}

const bank: Partial<Record<Situation, string[]>> = {};
for (const situation of SITUATIONS) bank[situation] = await write(situation);

await writeFile(
  TARGET,
  `import type { Situation } from './situation.js';

/**
 * Written by AI (${new Date().toISOString().slice(0, 10)}, tools/generate-commentary.ts), accepted by
 * problemWithLine, and read by a person before being committed.
 */
export const LINES: Readonly<Record<Situation, readonly string[]>> = ${JSON.stringify(bank, null, 2)};
`,
);
