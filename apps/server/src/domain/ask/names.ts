import type { Lineup } from '@krikbuzz/shared';
import type { Lineups } from '@krikbuzz/shared/cricket';

const same = (a: string, b: string) => a.toLowerCase() === b.trim().toLowerCase();

/** The full name of a player in this match, given the full name or one part of it. */
export function findPlayer(teams: Lineups, name: string): string | null {
  const everyone = teams.flatMap(({ players }) => players);
  const full = everyone.find((player) => same(player, name));
  if (full !== undefined) return full;
  const matches = everyone.filter((player) => player.split(' ').some((part) => same(part, name)));
  // Two players could share a name. Guessing would give a fan the wrong numbers.
  return matches.length === 1 ? (matches[0] ?? null) : null;
}

export function findTeam(teams: Lineups, name: string): Lineup | null {
  return (
    teams.find((team) =>
      [team.name, team.shortName, team.id, ...team.name.split(' ')].some((word) =>
        same(word, name),
      ),
    ) ?? null
  );
}
