import { Link } from 'wouter';
import { useSession } from '../auth/session-context.js';
import { AccountIcon } from './icons.js';
import styles from './layout.module.css';

/** The top corner: a way in, or who you are and a way out. */
export function Account() {
  const { session, store } = useSession();
  if (!session) {
    return (
      <Link href="/login" className={styles.iconButton}>
        <AccountIcon />
        Log in
      </Link>
    );
  }
  return (
    <>
      <span className={styles.accountName}>{session.user.name}</span>
      <button
        type="button"
        className={styles.iconButton}
        aria-label={`Log out ${session.user.name}`}
        onClick={store.logout}
      >
        Log out
      </button>
    </>
  );
}
