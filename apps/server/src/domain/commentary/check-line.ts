import { unsupportedWord } from './check-words.js';
import { blanksFor, type Situation } from './situation.js';

/** Words that are true by definition in one situation, though not in others. */
const TRUE_HERE: Partial<Record<Situation, readonly string[]>> = {
  single: ['single', 'one'],
  two: ['two', 'couple', 'pair', 'brace', 'double'],
  three: ['three'],
  four: ['four', 'boundary'],
  six: ['six', 'maximum'],
  leg_bye: ['pad', 'pads'],
};

/** Words that would be false in one situation: another way of getting out, or runs that are not the batter's. */
const FALSE_HERE: Partial<Record<Situation, RegExp>> = {
  three: /three (runs )?out/i,
  wide: /\{batter\}('s| (scores|gets|gains|adds|collects))/,
  no_ball: /\{batter\} (scores|gains|adds|collects)/,
  bye: /\{batter\} (scores|adds|hits|pokes)/,
  leg_bye: /\{batter\} (scores|adds|hits)/,
  bowled: /caught|stumped|run out|lbw/i,
  caught: /stump|run out|lbw|bowled/i,
  lbw: /caught (out|by)|stump|bowled|run out|off the .*bat/i,
  run_out: /caught|bowled|lbw|stumped/i,
  stumped: /caught|bowled|lbw|run out/i,
};

const MIN_LENGTH = 15;
const MAX_LENGTH = 110;

/**
 * Checks a line that was written in advance, with blanks such as `{batter}`.
 * Returns what is wrong with it, or null if it can never say anything untrue.
 */
export function problemWithLine(line: string, situation: Situation): string | null {
  if (line.length < MIN_LENGTH || line.length > MAX_LENGTH) return 'length';
  if (!/^[A-Za-z{][A-Za-z{}' ,;:!?.-]*[.!?]$/.test(line)) return 'characters';

  const blanks: readonly string[] = blanksFor(situation);
  const used = [...line.matchAll(/\{([^{}]*)\}/g)].map((match) => match[1] ?? '');
  const unknown = used.find((name) => !blanks.includes(name));
  if (unknown !== undefined) return `unknown blank {${unknown}}`;
  if (/[{}]/.test(line.replaceAll(/\{[a-z]+\}/g, ''))) return 'broken blank';
  if (used.length === 0) return 'no player';

  // A capital letter inside a sentence would be a name we did not supply.
  if (/[^.!?\s]\s+[A-Z]/.test(line)) return 'unknown name';

  if (FALSE_HERE[situation]?.test(line)) return 'not true here';
  const word = unsupportedWord(line, TRUE_HERE[situation] ?? []);
  return word === null ? null : `not in our data: ${word}`;
}
