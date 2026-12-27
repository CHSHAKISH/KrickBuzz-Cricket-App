import type { Ball } from '@krikbuzz/shared';
import { memo, useMemo, useState } from 'react';
import { outcome, surname, toneOf } from '../match/describe.js';
import { teamOf, type MatchState } from '../match/match-state.js';
import { oversOf, type OverSummary } from '../match/overs.js';
import { BallMark } from './ball-mark.js';
import styles from './feed.module.css';

const OVERS_SHOWN = 4;

/** Every ball of the run, newest first, grouped by over. */
export function Feed({ match }: { match: MatchState }) {
  const [shown, setShown] = useState(OVERS_SHOWN);
  const overs = useMemo(() => oversOf(match.balls), [match.balls]);

  return (
    <section className={styles.feed} aria-labelledby="feed-title">
      <h2 id="feed-title" className="sr-only">
        Ball by ball
      </h2>
      {overs.slice(0, shown).map((over) => {
        const innings = match.innings[over.innings - 1];
        const team = innings && teamOf(match, innings.battingTeam).shortName;
        return <Over key={over.key} over={over} team={team ?? ''} />;
      })}
      {overs.length > shown && (
        <button
          type="button"
          className={styles.more}
          onClick={() => {
            setShown(shown + 8);
          }}
        >
          Show earlier overs
        </button>
      )}
    </section>
  );
}

function Over({ over, team }: { over: OverSummary; team: string }) {
  const last = over.balls[0];
  return (
    <article className={styles.over}>
      <header className={styles.overHeader}>
        <h3>
          {team} over {over.over}
        </h3>
        <p>
          {over.runs} {over.runs === 1 ? 'run' : 'runs'}
          {over.wickets > 0 && `, ${over.wickets} ${over.wickets === 1 ? 'wicket' : 'wickets'}`}
          {over.complete && last && ` · ${last.score.runs}/${last.score.wickets}`}
        </p>
      </header>
      <ol>
        {over.balls.map((ball) => (
          <BallRow key={ball.seq} ball={ball} />
        ))}
      </ol>
    </article>
  );
}

/** Memoised: a ball never changes, so older rows are not drawn again for each new one. */
const BallRow = memo(function BallRow({ ball }: { ball: Ball }) {
  return (
    <li className={`${styles.ball} ${styles[toneOf(ball)] ?? ''} ${styles.fresh ?? ''}`}>
      <span className={styles.number}>
        {ball.over - 1}.{ball.ball}
      </span>
      <BallMark ball={ball} />
      <div>
        <p className={styles.outcome}>{outcome(ball)}</p>
        <p className={styles.names}>
          {surname(ball.bowler)} to {surname(ball.striker)}
        </p>
        <p className={styles.commentary}>{ball.commentary}</p>
      </div>
    </li>
  );
});
