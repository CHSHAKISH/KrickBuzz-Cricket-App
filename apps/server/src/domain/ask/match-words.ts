import type { InningsNumber } from '@krikbuzz/shared';
import type { Lineups } from '@krikbuzz/shared/cricket';
import { lookup, type Lookup, type LookupName } from './lookup.js';

/** The first pattern that fits decides, so the narrow ones come before the wide ones. */
const PATTERNS: readonly (readonly [LookupName, RegExp])[] = [
  ['best_strike_rate', /\b(best|highest) strike rate\b|\bfastest (scorer|batter)\b/],
  ['best_economy', /\bbest economy( rate)?\b|\bmost economical( bowler)?\b/],
  ['most_sixes', /\bmost (sixes|6s)\b/],
  ['most_fours', /\bmost (fours|4s)\b/],
  ['best_bowler', /\b(most wickets|(best|top|leading) (bowler|bowling|wicket taker))\b/],
  [
    'top_scorer',
    /\b(most runs|(top|highest|leading|best) (run )?(scorer|score|batter|batsman)|top scored)\b/,
  ],
  ['best_over', /\b(best|biggest|most expensive|highest scoring) over\b/],
  ['last_over', /\b(last|previous) over\b/],
  ['this_over', /\b(this|current) over\b/],
  ['last_wicket', /\b(last|latest) (wicket|batter out)\b|\bgot out last\b/],
  ['last_ball', /\b(last|latest) ball\b/],
  [
    'chase',
    /\b(target|required( run)? rate|runs? (are |is )?(needed|required|left)|needs? to win|runs to win|balls? (are )?(left|remaining))\b/,
  ],
  ['run_rate', /\b(run ?rate|scoring rate)\b/],
  ['partnership', /\bpartnership\b/],
  ['extras', /\b(extras|wides|no balls|leg byes|byes)\b/],
  ['boundaries', /\b(boundaries|fours and sixes|fours|sixes)\b/],
  [
    'match_state',
    /\b(who (is )?(winning|won)|won the match|winner|(match|state) (situation|status|result)|result)\b/,
  ],
  ['squad', /\b(squads?|line ?ups?|players)\b/],
  ['teams', /\b(which|what) teams\b|\bwho (is )?playing\b|\bbatted first\b/],
  ['at_crease', /\b(who (is )?(batting|bowling|on strike)|at the crease|on strike)\b/],
  ['wickets', /\b(wickets|fall of wickets|who (is|got) out)\b/],
  ['score', /\b(score|total)\b/],
];

/** Words that never change what is asked for. */
const FILLER = new Set(
  `a an and any are at by came can current currently did do does far fallen for from get gets give given got had has
  have hit how i in is it made make many match me much need needed now of on please right
  s scored show so taken tell that the their there they this today us was we were what who
  with you far runs run team innings scoring lost teams game were which so been bowled`.split(
    /\s+/,
  ),
);

const INNINGS: readonly (readonly [RegExp, InningsNumber])[] = [
  [/\b(first|1st) innings\b/, 1],
  [/\b(second|2nd) innings\b/, 2],
];

const words = (text: string) =>
  text
    .toLowerCase()
    .replaceAll(/['’]s\b/g, '')
    .replaceAll(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();

/**
 * Understands common questions without AI. It must recognise every word. One unknown word
 * could change the meaning ("top scorer of the World Cup"), so then it gives up.
 */
export function matchWords(question: string, teams: Lineups): Lookup | null {
  let rest = ` ${words(question)} `;
  const cut = (pattern: RegExp) => {
    const found = pattern.exec(rest);
    if (found) rest = rest.replace(found[0], ' ');
    return found;
  };

  let player: string | null = null;
  for (const name of teams.flatMap(({ players }) => players)) {
    const [first = '', last = ''] = name.split(' ').map(words);
    if (!cut(new RegExp(`(?<= )(${first} ${last}|${last}|${first})(?= )`))) continue;
    // A question about two players needs two answers.
    if (player !== null) return null;
    player = name;
  }
  let team: string | null = null;
  for (const { name, shortName } of teams) {
    const all = [name, ...name.split(' '), shortName].map(words);
    if (!cut(new RegExp(`(?<= )(${all.join('|')})(?= )`))) continue;
    if (team !== null) return null;
    team = name;
  }
  const innings = INNINGS.find(([pattern]) => cut(pattern) !== null)?.[1] ?? null;
  const number = cut(/\bover (?:number )?(\d{1,3})\b/)?.[1] ?? null;

  if (player !== null) {
    cut(/\b(strike rate|economy( rate)?|balls|wickets?|fours|sixes|out|doing|score|batting)\b/);
  }
  const name: LookupName | undefined =
    player !== null
      ? 'player'
      : number !== null
        ? 'over'
        : PATTERNS.find(([, pattern]) => cut(pattern) !== null)?.[0];
  if (name === undefined || rest.split(' ').some((word) => word !== '' && !FILLER.has(word))) {
    return null;
  }
  return lookup(name, { player, team, innings, over: number === null ? null : Number(number) });
}
