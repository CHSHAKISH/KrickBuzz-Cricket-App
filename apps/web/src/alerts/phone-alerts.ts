import type { AlertKey, AlertsOn } from '@krikbuzz/shared';
import { api } from '../api/client.js';
import { readStorage, writeStorage } from '../lib/storage.js';

/** The run that this phone has alerts for. */
const KEY = 'krikbuzz.alerts';
const PATH = '/api/matches/demo/alerts';

/** A reason to show to the fan. */
export class AlertsBlockedError extends Error {}

export type Support = 'yes' | 'after-installing' | 'no';

/** iPhones allow notifications only for apps on the home screen. */
export function alertSupport(): Support {
  if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) {
    return 'yes';
  }
  return /iPhone|iPad/.test(navigator.userAgent) ? 'after-installing' : 'no';
}

/** Whether this phone will be told about wickets of the match on screen. */
export function alertsAreOn(run: number): boolean {
  return Number(readStorage(KEY)) >= run && Notification.permission === 'granted';
}

export async function turnAlertsOn(): Promise<void> {
  // First, because browsers ask the fan only straight after a tap.
  if ((await Notification.requestPermission()) !== 'granted') {
    throw new AlertsBlockedError(
      'Notifications are blocked for this site. You can allow them in your browser settings.',
    );
  }
  const phone = await registration();
  const { publicKey } = await api<AlertKey>('/api/alerts/key');
  // An old subscription may belong to another key, which would make the new one fail.
  await (await phone.pushManager.getSubscription())?.unsubscribe();
  const subscription = await phone.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: publicKey,
  });
  const { run } = await api<AlertsOn>(PATH, { method: 'POST', body: subscription.toJSON() });
  writeStorage(KEY, String(run));
}

export async function turnAlertsOff(): Promise<void> {
  writeStorage(KEY, null);
  const subscription = await (await registration()).pushManager.getSubscription();
  if (!subscription) return;
  const { endpoint } = subscription;
  // This alone already stops them, even if our server cannot be reached.
  await subscription.unsubscribe();
  await api(PATH, { method: 'DELETE', body: { endpoint } });
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const found = await navigator.serviceWorker.getRegistration();
  if (!found) throw new AlertsBlockedError('Alerts are not ready yet. Reload the page and retry.');
  return navigator.serviceWorker.ready;
}
