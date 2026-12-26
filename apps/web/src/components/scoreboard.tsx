import { formatOvers, runRate, type InningsState } from '@krikbuzz/shared/cricket';
import { chaseOf } from '../match/chase.js';
import { spokenBall } from '../match/describe.js';
import { resultOf, teamOf, type MatchState } from '../match/match-state.js';
import { BallMark } from './ball-mark.js';
import styles from './scoreboard.module.css';

/** The score, always in view, and who is batting and bowling. */
export function Scoreboard({ match }: { match: MatchState }) {
  const innings = match.innings.at(-1);
  if (!innings) return null;
  const team = teamOf(match, innings.battingTeam);
  const overs = formatOvers(innings.legalBalls);

  return (
    <>
      <section className={styles.score} data-theme="dark" aria-label="Score">
        <h1 className={styles.team}>
          <span className={styles.full}>{team.name}</span>
          <span className={styles.short}>{team.shortName}</span>
        </h1>
        <p className="sr-only">
          {innings.runs} for {innings.wickets} after {overs} overs
        </p>
        <div className={styles.plates} aria-hidden="true">
          <Plates value={innings.runs} />
          <span className={styles.slash}>/</span>
          <Plates value={innings.wickets} />
        </div>
        <p className={styles.overs} aria-hidden="true">
          {overs}
          <small>of 20 overs</small>
        </p>
      </section>
      <Details match={match} innings={innings} />
    </>
  );
}

function Plates({ value }: { value: number }) {
  const digits = String(value).split('');
  return digits.map((digit, index) => (
    // The key contains the digit, so a changed number is a new plate and slides in.
    <span
      key={`${digits.length - index}:${digit}`}
      className={`${styles.plate} ${styles.changed ?? ''}`}
    >
      {digit}
    </span>
  ));
}

function Details({ match, innings }: { match: MatchState; innings: InningsState }) {
  const [first] = match.innings;
  const chase = chaseOf(innings);
  const result = resultOf(match);
  return (
    <section className={styles.details} data-theme="dark" aria-label="Match situation">
      {result !== null && <p className={styles.need}>{result}</p>}
      {chase && (
        <p className={styles.need}>
          Need {chase.runsNeeded} from {chase.ballsLeft} balls
        </p>
      )}
      <p className={styles.summary}>
        {innings.number === 2 && first && (
          <span>
            {teamOf(match, first.battingTeam).shortName}{' '}
            <strong>
              {first.runs}/{first.wickets}
            </strong>
          </span>
        )}
        <span>
          Run rate <strong>{runRate(innings.runs, innings.legalBalls).toFixed(2)}</strong>
        </span>
        {chase && (
          <span>
            Required <strong>{chase.requiredRate.toFixed(2)}</strong>
          </span>
        )}
        {innings.freeHit && <strong>Free hit</strong>}
      </p>
      <ThisOver match={match} />
      {!innings.end && <AtTheCrease innings={innings} />}
    </section>
  );
}

function ThisOver({ match }: { match: MatchState }) {
  const last = match.balls.at(-1);
  if (!last) return null;
  const balls = match.balls
    .slice(-20)
    .filter(({ innings, over }) => innings === last.innings && over === last.over);
  return (
    <ol className={styles.thisOver} aria-label={`Over ${last.over} so far`}>
      {balls.map((ball) => (
        <li key={ball.seq}>
          <BallMark ball={ball} />
          <span className="sr-only">{spokenBall(ball)}</span>
        </li>
      ))}
    </ol>
  );
}

function AtTheCrease({ innings }: { innings: InningsState }) {
  const batting = innings.batters.filter(
    ({ name }) => name === innings.striker || name === innings.nonStriker,
  );
  const bowlerName = innings.bowler ?? innings.previousBowler;
  const bowler = innings.bowlers.find(({ name }) => name === bowlerName);
  return (
    <ul className={styles.players} aria-label="Batting and bowling now">
      {batting.map(({ name, runs, balls }) => (
        <li key={name} className={styles.player}>
          <span className={name === innings.striker ? styles.striker : undefined}>
            {name}
            {name === innings.striker && <span className="sr-only">, on strike</span>}
          </span>
          <span className={`${styles.figures} ${styles.dim ?? ''}`}>
            <b>{runs}</b> ({balls}
            <span className="sr-only"> balls</span>)
          </span>
        </li>
      ))}
      {bowler && (
        <li className={`${styles.player} ${styles.bowler ?? ''}`}>
          <span>
            <span className="sr-only">Bowling: </span>
            {bowler.name}
          </span>
          <span className={styles.figures}>
            <b>
              {bowler.wickets}/{bowler.runs}
            </b>{' '}
            ({formatOvers(bowler.legalBalls)})
          </span>
        </li>
      )}
    </ul>
  );
}
