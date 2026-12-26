import type { InningsScorecard } from '@krikbuzz/shared';
import { toInningsScorecard, type InningsState } from '@krikbuzz/shared/cricket';
import { useId } from 'react';
import { surname } from '../match/describe.js';
import { teamOf, type MatchState } from '../match/match-state.js';
import styles from './scorecard.module.css';

type Batter = InningsScorecard['batters'][number];

/** The full card of one innings, worked out from its balls. */
export function InningsCard({ match, innings }: { match: MatchState; innings: InningsState }) {
  const card = toInningsScorecard(innings, (id) => teamOf(match, id));
  const { score, extras } = card;
  const yetToBat = innings.battingOrder.slice(innings.batters.length);
  const titleId = useId();

  return (
    <article className={styles.card} aria-labelledby={titleId}>
      <header className={styles.title}>
        <h2 id={titleId}>{card.battingTeam.name}</h2>
        <p className={styles.total}>
          {score.runs}/{score.wickets} <small>({score.overs} overs)</small>
        </p>
      </header>
      <table className={styles.table}>
        <caption>Batting</caption>
        <thead>
          <tr>
            <th scope="col">Batter</th>
            <Column short="R" full="Runs" />
            <Column short="B" full="Balls" />
            <Column short="4s" full="Fours" />
            <Column short="6s" full="Sixes" />
            <Column short="SR" full="Strike rate" />
          </tr>
        </thead>
        <tbody>
          {card.batters.map((batter) => (
            <tr key={batter.name} className={batter.name === card.striker ? styles.now : undefined}>
              <th scope="row">
                {batter.name} <small>{howOut(batter, card)}</small>
              </th>
              <td className={styles.strong}>{batter.runs}</td>
              <td>{batter.balls}</td>
              <td>{batter.fours}</td>
              <td>{batter.sixes}</td>
              <td>{batter.strikeRate.toFixed(0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className={styles.notes}>
        <div>
          <dt>Extras: {extras.total}</dt>
          <dd>
            wides {extras.wides}, no-balls {extras.noBalls}, byes {extras.byes}, leg byes{' '}
            {extras.legByes}
          </dd>
        </div>
        {!card.complete && yetToBat.length > 0 && (
          <div>
            <dt>Yet to bat</dt>
            <dd>{yetToBat.join(', ')}</dd>
          </div>
        )}
        {card.fallOfWickets.length > 0 && (
          <div>
            <dt>Fall of wickets</dt>
            <dd>
              {card.fallOfWickets
                .map(
                  ({ wicket, runs, overs, player }) =>
                    `${runs}/${wicket} (${surname(player)}, ${overs})`,
                )
                .join(' · ')}
            </dd>
          </div>
        )}
      </dl>
      <table className={styles.table}>
        <caption>Bowling: {card.bowlingTeam.name}</caption>
        <thead>
          <tr>
            <th scope="col">Bowler</th>
            <Column short="O" full="Overs" />
            <Column short="M" full="Maidens" />
            <Column short="R" full="Runs" />
            <Column short="W" full="Wickets" />
            <Column short="ER" full="Economy rate" />
          </tr>
        </thead>
        <tbody>
          {card.bowlers.map((bowler) => (
            <tr key={bowler.name} className={bowler.name === card.bowler ? styles.now : undefined}>
              <th scope="row">{bowler.name}</th>
              <td>{bowler.overs}</td>
              <td>{bowler.maidens}</td>
              <td>{bowler.runs}</td>
              <td className={styles.strong}>{bowler.wickets}</td>
              <td>{bowler.economy.toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  );
}

function Column({ short, full }: { short: string; full: string }) {
  return (
    <th scope="col">
      <abbr title={full} aria-label={full} style={{ textDecoration: 'none' }}>
        {short}
      </abbr>
    </th>
  );
}

/** The way a printed scorecard says it: "c Lagoonia b Driftwal". */
export function howOut(
  { name, dismissal }: Batter,
  { striker, nonStriker }: Pick<InningsScorecard, 'striker' | 'nonStriker'>,
): string {
  if (!dismissal) return name === striker || name === nonStriker ? 'batting' : 'not out';
  const bowler = `b ${surname(dismissal.bowler)}`;
  const fielder = dismissal.fielder === null ? null : surname(dismissal.fielder);
  switch (dismissal.kind) {
    case 'bowled':
      return bowler;
    case 'lbw':
      return `lbw ${bowler}`;
    case 'caught':
      if (dismissal.fielder === dismissal.bowler) return `c and ${bowler}`;
      return fielder === null ? `caught ${bowler}` : `c ${fielder} ${bowler}`;
    case 'stumped':
      return fielder === null ? `stumped ${bowler}` : `st ${fielder} ${bowler}`;
    case 'run_out':
      return fielder === null ? 'run out' : `run out (${fielder})`;
  }
}
