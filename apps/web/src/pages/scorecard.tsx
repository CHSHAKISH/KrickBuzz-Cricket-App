import { InningsStories } from '../components/innings-story.js';
import { InningsCard } from '../components/scorecard.js';
import type { MatchState } from '../match/match-state.js';
import styles from './live.module.css';

/** Both innings, with the one being played now first. */
export function ScorecardPage({ match }: { match: MatchState }) {
  return (
    <div className={styles.page}>
      {match.innings.toReversed().map((innings) => (
        <InningsCard key={innings.number} match={match} innings={innings} />
      ))}
      <InningsStories />
    </div>
  );
}
