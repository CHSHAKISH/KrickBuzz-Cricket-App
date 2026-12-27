import type { ConnectionStatus } from '../match/live-connection.js';
import { useDelayed } from '../lib/use-delayed.js';
import { Message } from './message.js';
import styles from './status.module.css';

const NOTES: Partial<Record<ConnectionStatus, string>> = {
  offline: 'You are offline. This is the last score we received. Missed balls will follow.',
  reconnecting: 'Connection lost. Reconnecting; you will not miss a ball.',
};

const day = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** Says when the score on screen may be old. Short drops pass without a flash. */
export function ConnectionBanner({
  status,
  savedAt,
}: {
  status: ConnectionStatus;
  savedAt: number | null;
}) {
  const saved =
    savedAt === null
      ? null
      : `No connection. This is the match as you saw it on ${day.format(savedAt)}.`;
  const note = useDelayed(saved ?? NOTES[status] ?? null, 1_500);
  return <div role="status">{note !== null && <p className={styles.banner}>{note}</p>}</div>;
}

/** The shape of the page while the match loads. */
export function MatchSkeleton() {
  return (
    <div className={styles.skeleton} role="status">
      <span className="sr-only">Loading the match</span>
      <div className={`${styles.block} ${styles.board ?? ''}`} />
      {[1, 2, 3, 4].map((row) => (
        <div key={row} className={styles.block} />
      ))}
    </div>
  );
}

export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert">
      <Message title="The match did not load">
        <p>{message} We keep trying in the background.</p>
        <button type="button" className={styles.button} onClick={onRetry}>
          Try again
        </button>
      </Message>
    </div>
  );
}

export function NoBallsYet() {
  return (
    <Message title="The match is about to start">
      <p>The first ball will appear here by itself.</p>
    </Message>
  );
}
