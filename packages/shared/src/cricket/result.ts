import { MAX_WICKETS, type InningsState } from './innings.js';

type Finished = Pick<InningsState, 'runs' | 'wickets' | 'battingTeam' | 'end'>;

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** Describes the winner, or returns null while the match is still going. */
export function matchResult(
  first: Finished | undefined,
  second: Finished | undefined,
  teamName: (id: string) => string,
): string | null {
  if (!first?.end || !second?.end) return null;
  if (second.runs > first.runs) {
    const wicketsLeft = MAX_WICKETS - second.wickets;
    return `${teamName(second.battingTeam)} won by ${plural(wicketsLeft, 'wicket')}`;
  }
  if (second.runs === first.runs) return 'Match tied';
  return `${teamName(first.battingTeam)} won by ${plural(first.runs - second.runs, 'run')}`;
}
