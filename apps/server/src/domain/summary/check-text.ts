import { unsupportedWord } from '../commentary/check-words.js';
import { EVERY_NAME } from '../teams.js';

/** Fine when talking about a whole innings, though not about a single ball. */
const ALLOWED = [
  'innings',
  'match',
  'partnership',
  'boundary',
  'boundaries',
  'maximum',
  'over',
  'last',
  'final',
  'finally',
  'powerplay',
  'pace',
  'quick',
  'fast',
  'length',
  'point',
  'ground',
  'pair',
];

/** Who won is for our own code to say. */
const RESULT =
  /\b(won|win|wins|winning|winners?|victory|beat|beats|beaten|defeat\w*|los[et]\w*|lost)\b/i;

/** We do not tell the AI when things happened, and it liked to guess. */
const TIMING = /\b(early|earlier|late|later|soon|quickly|overnight|started|ended)\b/i;

/**
 * Checks a sentence the AI wrote about an innings. It may praise, but it may not claim a
 * number, a detail we never saved, a result, or a player it was not told about.
 * Returns the problem, or null.
 */
export function problemWithText(
  text: string,
  names: readonly string[],
  { min, max, chasing }: { min: number; max: number; chasing: boolean },
): string | null {
  if (text.length < min || text.length > max) return 'length';
  if (/[^\p{L}\s.,!?'’:;–-]/u.test(text)) return 'a number or an unusual character';
  if (RESULT.test(text)) return 'a result';
  if (TIMING.test(text)) return 'a guess about time';
  // Only the second innings has a target.
  if (!chasing && /\bchas(e|es|ed|ing)\b/i.test(text)) return 'a chase';
  const known = names.flatMap((name) => [name, ...name.split(' ')]);
  let rest = text;
  // Longer names first, so "Coastal Comets" goes before "Comets".
  for (const name of known.toSorted((a, b) => b.length - a.length)) {
    rest = rest.replaceAll(new RegExp(`\\b${name}\\b`, 'gi'), ' ');
  }
  // Anywhere in a word, which also finds misspelt names such as "MonMonsoon".
  const stranger = EVERY_NAME.flatMap((name) => name.split(' ')).find((name) =>
    rest.toLowerCase().includes(name.toLowerCase()),
  );
  if (stranger !== undefined) return `the name ${stranger}`;
  const word = unsupportedWord(rest.replaceAll(/[-–]/g, ' '), ALLOWED);
  return word === null ? null : `the word ${word}`;
}
