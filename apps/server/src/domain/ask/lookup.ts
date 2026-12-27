import type { InningsNumber } from '@krikbuzz/shared';

/** Every fact a fan can ask for, with what the AI is told about it. */
export const LOOKUPS = {
  match_state: 'who is winning, who won, how the match stands',
  score: 'the total of a team, wickets lost, overs bowled',
  run_rate: 'the current run rate',
  chase: 'the target, runs needed, required run rate, balls left',
  teams: 'which teams play, who batted first',
  squad: 'the names of all players in a team',
  top_scorer: 'the batter with the most runs, the best batter',
  best_bowler: 'the bowler with the most wickets, the best bowler',
  most_fours: 'the batter with the most fours',
  most_sixes: 'the batter with the most sixes',
  best_strike_rate: 'the fastest scoring batter',
  best_economy: 'the bowler giving away the fewest runs an over',
  player: 'runs, balls, wickets, strike rate, or how one player got out. Needs player',
  at_crease: 'the two batters and the bowler right now: who is batting, who is bowling',
  partnership: 'the current partnership',
  last_wicket: 'who got out last, and how',
  wickets: 'every wicket, and the score when it fell',
  boundaries: 'the number of fours and sixes of a team',
  extras: 'wides, no-balls, byes and leg byes',
  over: 'the runs in one over by its number. Needs over',
  this_over: 'the over being bowled now',
  last_over: 'the last completed over',
  best_over: 'the over with the most runs',
  last_ball: 'what happened on the latest ball',
} as const;

export type LookupName = keyof typeof LOOKUPS;

/** What to look up. It never holds an answer: the answer comes from the saved balls. */
export interface Lookup {
  readonly name: LookupName;
  readonly player: string | null;
  readonly team: string | null;
  readonly innings: InningsNumber | null;
  readonly over: number | null;
}

export const lookup = (name: LookupName, change: Partial<Lookup> = {}): Lookup => ({
  name,
  player: null,
  team: null,
  innings: null,
  over: null,
  ...change,
});
