import type { AlertSubscription } from '@krikbuzz/shared';
import { createECDH, hkdfSync } from 'node:crypto';
import { generateRequestDetails, type RequestOptions } from 'web-push';
import type { Log, PushSender } from '../../application/ports.js';

/** A phone that is off for longer gets nothing: an old wicket is no news. */
const KEEP_SECONDS = 90;
const TIMEOUT_MS = 5_000;

export interface WebPushOptions {
  /** The server's main secret. The key that signs alerts is worked out from it. */
  secret: string;
  /** Tells the push services who is sending, as they require. */
  siteUrl: string;
  fetch?: typeof fetch;
}

/** Sends encrypted notifications through the push services of the browser makers. */
export class WebPushSender implements PushSender {
  readonly publicKey: string;
  private readonly request: RequestOptions;
  private readonly fetch: typeof fetch;

  constructor(
    { secret, siteUrl, fetch: send = fetch }: WebPushOptions,
    private readonly log: Log,
  ) {
    const { publicKey, privateKey } = signingKeys(secret);
    this.publicKey = publicKey;
    this.fetch = send;
    this.request = {
      vapidDetails: { subject: siteUrl, publicKey, privateKey },
      TTL: KEEP_SECONDS,
      urgency: 'high',
      // A newer alert replaces one that is still waiting to be delivered.
      topic: 'wicket',
    };
  }

  async send(phone: AlertSubscription, payload: string): Promise<'sent' | 'gone' | 'failed'> {
    let details;
    try {
      details = generateRequestDetails(phone, payload, this.request);
    } catch {
      // Keys that only look right. This can never work.
      return 'gone';
    }
    const headers = new Headers();
    for (const [name, value] of Object.entries(details.headers)) {
      if (name !== 'Content-Length') headers.set(name, value);
    }
    try {
      const response = await this.fetch(details.endpoint, {
        method: 'POST',
        headers,
        body: new Uint8Array(details.body),
        // Following one could lead to an address we did not check.
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      await response.body?.cancel();
      if (response.ok) return 'sent';
      // The address of a phone is private, so only the name of the service is logged.
      const service = new URL(details.endpoint).hostname;
      this.log.warn({ status: response.status, service }, 'an alert was not accepted');
      return [400, 401, 403, 404, 410].includes(response.status) ? 'gone' : 'failed';
    } catch {
      return 'failed';
    }
  }
}

/**
 * The same secret always gives the same keys, on every server and after every restart, and
 * nobody has to store one more key. The keys do not reveal the secret.
 */
function signingKeys(secret: string): { publicKey: string; privateKey: string } {
  const key = Buffer.from(hkdfSync('sha256', secret, '', 'krikbuzz wicket alerts', 32));
  const curve = createECDH('prime256v1');
  curve.setPrivateKey(key);
  return { publicKey: curve.getPublicKey('base64url'), privateKey: key.toString('base64url') };
}
