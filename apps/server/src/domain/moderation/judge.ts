import { EVERY_NAME } from '../teams.js';
import {
  BLOCKED_ANYWHERE,
  BLOCKED_EMOJI,
  BLOCKED_PHRASES,
  BLOCKED_START,
  BLOCKED_WORDS,
  DOUBTFUL_WORDS,
  HARMLESS_WORDS,
} from './word-lists.js';

/** `unknown` means the lists cannot tell, which is normal for an ordinary sentence. */
export type Judgement = 'blocked' | 'doubtful' | 'harmless' | 'unknown';

/** Signs and foreign letters used in place of the letter they look like. */
const LOOKALIKES: Record<string, string> = {
  '@': 'a',
  $: 's',
  '€': 'e',
  а: 'a',
  е: 'e',
  о: 'o',
  р: 'p',
  с: 'c',
  і: 'i',
  и: 'u',
  у: 'u',
  х: 'x',
  к: 'k',
  т: 't',
  н: 'h',
  в: 'b',
};
const DIGITS: Record<string, string> = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b' };

const escape = (letter: string) => letter.replace(/[.*+?^${}()|[\]\\]/, String.raw`\$&`);

/**
 * Every letter may be repeated ("fuuuck") and all but the first may be a star ("f**k").
 * A star at the start is not accepted, or "****" would match every word.
 */
function spellings(word: string): string {
  const [first = '', ...rest] = Array.from(word.normalize('NFKD'), escape);
  return `${first}+${rest.map((letter) => `(?:${letter}|\\*)+`).join('')}`;
}
const anyOf = (words: readonly string[]) => `(?:${words.map(spellings).join('|')})`;

const BLOCKED = new RegExp(
  `${anyOf(BLOCKED_ANYWHERE)}|^${anyOf(BLOCKED_START)}|^${anyOf(BLOCKED_WORDS)}$`,
  'u',
);
/** One word written as two. Only the exact word counts, or "bit cheeky" would be blocked. */
const BLOCKED_PAIR = new RegExp(`^${anyOf([...BLOCKED_ANYWHERE, ...BLOCKED_START])}$`, 'u');
const DOUBTFUL = new RegExp(`^${anyOf(DOUBTFUL_WORDS)}$`, 'u');
const NAMES = new Set(EVERY_NAME.flatMap((name) => name.toLowerCase().split(/[\s-]+/)));

/** The words of a message in one simple spelling. */
function wordsOf(text: string): string[] {
  const plain = text
    // Turns decorated letters such as 𝐟 or ú into ordinary ones. Hindi vowel signs stay.
    .normalize('NFKD')
    .replaceAll(/[\u0300-\u036F\u200C\u200D]/g, '')
    .toLowerCase()
    .replaceAll(/['’]/g, '')
    .replaceAll(/[@$€а-яі]/g, (sign) => LOOKALIKES[sign] ?? sign)
    .replaceAll(/(?<=\p{L})[!|](?=\p{L})/gu, 'i');
  const parts = plain.match(/[\p{L}\p{M}\p{N}*]+/gu) ?? [];
  const words = parts.map((part) =>
    /\p{L}/u.test(part) ? part.replaceAll(/\d/g, (digit) => DIGITS[digit] ?? digit) : part,
  );
  // "f u c k", "f.u.c.k" and "fu c k y" become one word. Pieces of two letters join in only
  // next to at least three single ones, because ordinary sentences have short words too.
  const joined: string[] = [];
  let pieces: string[] = [];
  for (const word of [...words, '']) {
    if (/^[\p{L}*]{1,2}$/u.test(word)) {
      pieces.push(word);
      continue;
    }
    if (pieces.filter(({ length }) => length === 1).length >= 3) joined.push(pieces.join(''));
    pieces = [];
  }
  return [...words, ...joined];
}

/** A first look at a chat message or a name, without AI. */
export function judge(text: string): Judgement {
  if (BLOCKED_EMOJI.test(text)) return 'blocked';
  const words = wordsOf(text);
  const pairs = words.slice(1).map((word, index) => `${words[index] ?? ''}${word}`);
  const sentence = ` ${words.join(' ')} `;
  if (
    words.some((word) => BLOCKED.test(word)) ||
    pairs.some((pair) => BLOCKED_PAIR.test(pair)) ||
    BLOCKED_PHRASES.some((phrase) => sentence.includes(` ${phrase} `))
  ) {
    return 'blocked';
  }
  if (words.some((word) => DOUBTFUL.test(word))) return 'doubtful';
  const harmless = (word: string) =>
    /^\d+$/.test(word) || HARMLESS_WORDS.has(word) || NAMES.has(word);
  return words.every(harmless) ? 'harmless' : 'unknown';
}
