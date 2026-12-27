import type { Leaderboard, LeaderboardEntry, LeaderboardScope } from '@krikbuzz/shared';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'wouter';
import { api, ApiError } from '../api/client.js';
import { useSession } from '../auth/session-context.js';
import { useMatch } from '../match/match-context.js';
import { usePredictions } from '../predictions/prediction-context.js';
import styles from './leaderboard.module.css';

const SCOPES = [
  { scope: 'overall', label: 'All matches' },
  { scope: 'run', label: 'This match' },
] as const;

export function LeaderboardPage() {
  const [scope, setScope] = useState<LeaderboardScope>('overall');
  const { board, error, reload } = useLeaderboard(scope);
  const { session } = useSession();
  const { mine } = usePredictions();
  const me = session?.user.id;
  const standing = mine?.standing;
  const listed = board?.some(({ userId }) => userId === me) ?? true;

  return (
    <div className={styles.page}>
      <h1>Leaderboard</h1>
      <p className={styles.intro}>
        Fans earn points by predicting the runs in the next over.{' '}
        <Link href="/">Make a prediction</Link>
      </p>
      <div className={styles.scopes} role="group" aria-label="Which points to count">
        {SCOPES.map((option) => (
          <button
            key={option.scope}
            type="button"
            aria-pressed={scope === option.scope}
            onClick={() => {
              setScope(option.scope);
            }}
          >
            {option.label}
          </button>
        ))}
      </div>
      {board === null && error === null && <p role="status">Loading the leaderboard…</p>}
      {board === null && error !== null && (
        <div role="alert" className={styles.problem}>
          <p>{error}</p>
          <button type="button" onClick={reload}>
            Try again
          </button>
        </div>
      )}
      {board?.length === 0 && (
        <p className={styles.empty}>Nobody has made a prediction yet. You could be the first.</p>
      )}
      {board && board.length > 0 && (
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Rank</th>
              <th scope="col">Fan</th>
              <th scope="col">Exact</th>
              <th scope="col">Points</th>
            </tr>
          </thead>
          <tbody>
            {board.map((entry) => (
              <Row key={entry.userId} entry={entry} isMe={entry.userId === me} />
            ))}
            {scope === 'overall' && !listed && standing && <Row entry={standing} isMe />}
          </tbody>
        </table>
      )}
    </div>
  );
}

function Row({ entry, isMe }: { entry: LeaderboardEntry; isMe: boolean }) {
  return (
    <tr className={isMe ? styles.me : undefined}>
      <td className={styles.rank}>{entry.rank}</td>
      <th scope="row">
        {entry.name}
        {isMe && ' (you)'}
      </th>
      <td>
        {entry.correct} of {entry.scored}
      </td>
      <td className={styles.points}>{entry.points}</td>
    </tr>
  );
}

/** Loads the list, and again each time the server says that an over was scored. */
function useLeaderboard(scope: LeaderboardScope) {
  const { overResult } = useMatch();
  const [loaded, setLoaded] = useState<Leaderboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    const load = async () => {
      try {
        const answer = await api<Leaderboard>(`/api/matches/demo/leaderboard?scope=${scope}`);
        if (!current) return;
        setLoaded(answer);
        setError(null);
      } catch (problem) {
        if (!current) return;
        setError(problem instanceof ApiError ? problem.message : 'Something went wrong.');
      }
    };
    void load();
    return () => {
      current = false;
    };
  }, [scope, attempt, overResult]);

  const reload = useCallback(() => {
    setError(null);
    setAttempt((count) => count + 1);
  }, []);
  // The other list must not show under this heading while the right one loads.
  return { board: loaded?.scope === scope ? loaded.leaderboard : null, error, reload };
}
