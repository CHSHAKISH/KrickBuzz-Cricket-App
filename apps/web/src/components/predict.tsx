import type { MyPredictions, Prediction } from '@krikbuzz/shared';
import { BUCKETS, EXACT_POINTS, NEIGHBOUR_POINTS, type Bucket } from '@krikbuzz/shared/cricket';
import { useState } from 'react';
import { Link } from 'wouter';
import { ApiError } from '../api/client.js';
import { useSession } from '../auth/session-context.js';
import { teamOf, type MatchState } from '../match/match-state.js';
import {
  ballsUntilLock,
  isBeingBowled,
  isSameOver,
  nextOver,
  type OverId,
} from '../predictions/next-over.js';
import { usePredictions } from '../predictions/prediction-context.js';
import styles from './predict.module.css';

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** Guess the runs of the next over, and see how the last guesses went. */
export function Predict({ match }: { match: MatchState }) {
  const { session } = useSession();
  const { mine, place } = usePredictions();
  const [sending, setSending] = useState<Bucket | null>(null);
  const [failure, setFailure] = useState<{ over: OverId; text: string } | null>(null);

  const next = nextOver(match);
  const placed = mine?.predictions.find((prediction) => isSameOver(prediction, next));
  const chosen = placed?.bucket ?? sending;

  const choose = async (bucket: Bucket) => {
    if (chosen !== null) return;
    setSending(bucket);
    setFailure(null);
    try {
      await place(next, bucket);
    } catch (error) {
      const text = error instanceof ApiError ? error.message : 'Something went wrong. Try again.';
      setFailure({ over: next, text });
    }
    setSending(null);
  };

  return (
    <section className={styles.panel} aria-labelledby="predict-title">
      <header className={styles.header}>
        <h2 id="predict-title">{titleOf(match, next)}</h2>
        <p className={styles.lock}>{lockText(match)}</p>
      </header>
      {session ? (
        <>
          {/* Always the same three buttons, so keyboard focus survives a new over. */}
          <div className={styles.buckets} role="group" aria-label="Runs in this over">
            {BUCKETS.map((bucket) => (
              <button
                key={bucket}
                type="button"
                className={styles.bucket}
                aria-pressed={chosen === bucket}
                aria-disabled={chosen !== null}
                onClick={() => void choose(bucket)}
              >
                {bucket} <small>runs</small>
              </button>
            ))}
          </div>
          <div role="alert">
            {failure && isSameOver(failure.over, next) && (
              <p className={styles.error}>{failure.text}</p>
            )}
          </div>
          <p className={styles.note}>
            {placed
              ? 'Your guess is in. It cannot be changed.'
              : `${EXACT_POINTS} points if you are right, ${NEIGHBOUR_POINTS} if you are one box away. One guess per over.`}
          </p>
          {mine && <Progress match={match} mine={mine} />}
        </>
      ) : (
        <p className={styles.note}>
          Guess the runs in each over and climb the leaderboard.{' '}
          <Link href="/login?next=/">Log in to predict</Link>
        </p>
      )}
    </section>
  );
}

function Progress({
  match,
  mine: { predictions, standing },
}: {
  match: MatchState;
  mine: MyPredictions;
}) {
  const current = predictions.find((prediction) => isBeingBowled(prediction, match));
  const latest = predictions.find(({ status }) => status !== 'open');
  if (!standing) return null;
  return (
    <footer className={styles.progress}>
      <div>
        {current?.status === 'open' && (
          <p>
            Over {current.over} now: you said {current.bucket}.
          </p>
        )}
        <p role="status">{latest && resultText(latest)}</p>
      </div>
      <Link href="/leaderboard" className={styles.standing}>
        {plural(standing.points, 'point')}, rank {standing.rank}
      </Link>
    </footer>
  );
}

export function resultText({ over, bucket, runs, points }: Prediction): string {
  if (runs === null || points === null) {
    return `Over ${over} was not bowled, so your guess does not count.`;
  }
  const gained = points === 0 ? 'no points' : `+${points} points`;
  return `Over ${over} had ${plural(runs, 'run')}. You said ${bucket}: ${gained}.`;
}

function titleOf(match: MatchState, { run, innings, over }: OverId): string {
  if (run !== match.run) return 'Predict over 1 of the next match';
  const current = match.innings.at(-1);
  // In the second innings the other team bats.
  const id = current?.number === innings ? current.battingTeam : current?.bowlingTeam;
  const team = id === undefined ? '' : `${teamOf(match, id).shortName} `;
  return `Predict ${team}over ${over}`;
}

function lockText(match: MatchState): string {
  const balls = ballsUntilLock(match);
  return balls === 0 ? 'Locks with the next ball' : `Open for ${plural(balls, 'more ball')}`;
}
