import { Component, type ReactNode } from 'react';
import { Message } from './message.js';
import styles from './status.module.css';

/** Turns a crash while drawing the page into a message, instead of a blank screen. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert">
        <Message title="Something broke on this page">
          <p>The match goes on. Load the page again to return to it.</p>
          <button
            type="button"
            className={styles.button}
            onClick={() => {
              window.location.reload();
            }}
          >
            Load again
          </button>
        </Message>
      </div>
    );
  }
}
