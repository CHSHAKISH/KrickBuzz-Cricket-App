import { useState } from 'react';
import {
  AlertsBlockedError,
  alertsAreOn,
  alertSupport,
  turnAlertsOff,
  turnAlertsOn,
} from '../alerts/phone-alerts.js';
import { ApiError } from '../api/client.js';
import styles from './wicket-alerts.module.css';

/** Lets a fan close the app and still hear about wickets. */
export function WicketAlerts({ run }: { run: number }) {
  const [support] = useState(alertSupport);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (support === 'no') return null;

  const on = support === 'yes' && alertsAreOn(run);
  const change = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      await (on ? turnAlertsOff() : turnAlertsOn());
    } catch (error) {
      const known = error instanceof ApiError || error instanceof AlertsBlockedError;
      setProblem(known ? error.message : 'Alerts could not be changed. Please try again.');
    }
    setBusy(false);
  };

  return (
    <section className={styles.panel} aria-labelledby="alerts-title">
      <div>
        <h2 id="alerts-title">Wicket alerts</h2>
        <p id="alerts-note" className={styles.note}>
          {support === 'after-installing'
            ? 'On an iPhone, first add this app to your home screen: tap Share, then “Add to Home Screen”.'
            : 'At most one every 2 minutes. They stop when the match ends.'}
        </p>
      </div>
      {support === 'yes' && (
        <button
          type="button"
          role="switch"
          className={styles.switch}
          aria-checked={on}
          aria-disabled={busy}
          aria-labelledby="alerts-title"
          aria-describedby="alerts-note"
          onClick={() => void change()}
        >
          {busy ? 'Wait…' : on ? 'On' : 'Off'}
        </button>
      )}
      <p role="alert" className={styles.problem}>
        {problem}
      </p>
    </section>
  );
}
