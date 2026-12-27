import { useEffect, type ReactNode } from 'react';
import { formatOvers } from '@krikbuzz/shared/cricket';
import { Announcer } from '../components/announcer.js';
import { Scoreboard } from '../components/scoreboard.js';
import { ConnectionBanner, LoadError, MatchSkeleton, NoBallsYet } from '../components/status.js';
import { useMatch } from '../match/match-context.js';
import { teamOf, type MatchState } from '../match/match-state.js';

/** The scoreboard with one of the match pages below it, in every state the match can be in. */
export function MatchPage({ children }: { children: (match: MatchState) => ReactNode }) {
  const { match, connection, error, savedAt, reload } = useMatch();
  usePageTitle(match);

  if (!match)
    return error === null ? <MatchSkeleton /> : <LoadError message={error} onRetry={reload} />;
  return (
    <>
      <Announcer />
      {match.balls.length === 0 ? <NoBallsYet /> : <Scoreboard match={match} />}
      <ConnectionBanner status={connection} savedAt={savedAt} />
      {match.balls.length > 0 && children(match)}
    </>
  );
}

/** Shows the score in the browser tab. */
function usePageTitle(match: MatchState | null) {
  const innings = match?.innings.at(-1);
  const title =
    match && innings
      ? `${teamOf(match, innings.battingTeam).shortName} ${innings.runs}/${innings.wickets} (${formatOvers(innings.legalBalls)}) · Krikbuzz Live`
      : 'Krikbuzz Live';
  useEffect(() => {
    document.title = title;
    return () => {
      document.title = 'Krikbuzz Live';
    };
  }, [title]);
}
