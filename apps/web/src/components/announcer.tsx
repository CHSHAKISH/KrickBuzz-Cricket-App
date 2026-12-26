import { useMatch } from '../match/match-context.js';
import { spokenBall } from '../match/describe.js';
import { resultOf, type MatchState } from '../match/match-state.js';

/**
 * Tells screen-reader users about the moments that matter. Reading out every
 * ball would never let them hear anything else.
 */
export function Announcer() {
  const { match } = useMatch();
  return (
    <p className="sr-only" role="status">
      {match && lastMoment(match)}
    </p>
  );
}

export function lastMoment(match: MatchState): string {
  const result = resultOf(match);
  if (result !== null) return result;
  for (const ball of match.balls.toReversed()) {
    const { runs, wickets } = ball.score;
    if (ball.wicket) return `Wicket. ${spokenBall(ball)} ${runs} for ${wickets}.`;
    if (ball.legal && ball.ball === 6) return `End of over ${ball.over}. ${runs} for ${wickets}.`;
  }
  return '';
}
