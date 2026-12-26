import type { ReactNode } from 'react';
import styles from './message.module.css';

/** A whole-page note: what happened, and what to do next. */
export function Message({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className={styles.message}>
      <h1>{title}</h1>
      {children}
    </div>
  );
}
