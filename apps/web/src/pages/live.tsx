import { Feed } from '../components/feed.js';
import { Predict } from '../components/predict.js';
import { InningsStory } from '../components/innings-story.js';
import { InningsCard } from '../components/scorecard.js';
import { WicketAlerts } from '../components/wicket-alerts.js';
import type { MatchState } from '../match/match-state.js';
import styles from './live.module.css';

export function LivePage({ match }: { match: MatchState }) {
  const innings = match.innings.at(-1);
  return (
    <div className={styles.page}>
      {match.previousResult !== null && (
        <p className={styles.previous}>Last match: {match.previousResult}</p>
      )}
      <InningsStory />
      <Predict match={match} />
      <WicketAlerts run={match.run} />
      <div className={styles.columns}>
        {/* The key starts a new run with a short list again. */}
        <Feed key={match.run} match={match} />
        <aside className={styles.side} aria-label="Current innings">
          {innings && <InningsCard match={match} innings={innings} />}
        </aside>
      </div>
    </div>
  );
}
