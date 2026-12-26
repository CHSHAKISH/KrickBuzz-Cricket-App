import type { Ball } from '@krikbuzz/shared';
import { shortMark, toneOf } from '../match/describe.js';
import styles from './ball-mark.module.css';

/** One ball as a scorer would note it. Hidden from screen readers; say the outcome beside it. */
export function BallMark({ ball }: { ball: Ball }) {
  return (
    <span className={`${styles.mark} ${styles[toneOf(ball)] ?? ''}`} aria-hidden="true">
      {shortMark(ball)}
    </span>
  );
}
