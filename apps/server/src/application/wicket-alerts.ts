import type { AlertSubscription, AlertsOn, Ball } from '@krikbuzz/shared';
import { isPushService } from '../domain/alerts/push-services.js';
import { wicketText } from '../domain/alerts/wicket-text.js';
import { AppError } from './errors.js';
import type { AlertRepository, Log, MatchReader, PushSender } from './ports.js';
import { lineupsFor } from './replay.js';

export interface WicketAlertsOptions {
  /** Shortest time between two alerts to one phone. A wicket falls about once a minute. */
  gapMs: number;
  /** The most phones per run, so invented ones cannot overload a small server. */
  maxPhones: number;
}

const AT_ONCE = 20;

/** Tells phones about wickets while the app is closed. */
export class WicketAlerts {
  private last: Promise<void> = Promise.resolve();

  constructor(
    private readonly matches: MatchReader,
    private readonly phones: AlertRepository,
    private readonly sender: PushSender,
    private readonly log: Log,
    private readonly options: WicketAlertsOptions,
  ) {}

  get publicKey(): string {
    return this.sender.publicKey;
  }

  /** For the match being played, or the next one if it has just ended. */
  async turnOn(matchId: string, phone: AlertSubscription): Promise<AlertsOn> {
    if (!isPushService(phone.endpoint)) {
      throw new AppError(
        'invalid_input',
        'UNKNOWN_PUSH_SERVICE',
        'Alerts do not work with this browser yet.',
      );
    }
    const match = await this.matches.find(matchId);
    if (!match) throw new AppError('not_found', 'MATCH_NOT_FOUND', 'This match does not exist.');
    const run = match.innings[1]?.end ? match.currentRun + 1 : match.currentRun;
    if (!(await this.phones.save(matchId, run, phone, this.options.maxPhones))) {
      throw new AppError(
        'unavailable',
        'ALERTS_FULL',
        'Too many fans have alerts on for this match. Please try the next one.',
      );
    }
    return { run };
  }

  async turnOff(endpoint: string): Promise<void> {
    await this.phones.remove([endpoint]);
  }

  /** Never throws and never waits: alerts must not hold up the match. */
  onBall(ball: Ball): void {
    const team = lineupsFor(ball.run)[ball.innings - 1]?.shortName ?? '';
    const text = wicketText(ball, team);
    if (!text) return;
    this.last = this.last
      .then(() => this.send(ball, JSON.stringify(text)))
      .catch((err: unknown) => {
        this.log.error({ err, seq: ball.seq }, 'could not send wicket alerts');
      });
  }

  /** Resolves when the alerts so far have gone out. */
  async settled(): Promise<void> {
    await this.last;
  }

  private async send({ matchId, run, seq }: Ball, payload: string): Promise<void> {
    await this.phones.removeBefore(matchId, run);
    const phones = await this.phones.claimDue(matchId, run, this.options.gapMs);
    const gone: string[] = [];
    let sent = 0;
    // A few at a time, so a thousand phones do not mean a thousand open connections.
    const queue = phones.values();
    const worker = async () => {
      for (const phone of queue) {
        const outcome = await this.sender.send(phone, payload);
        if (outcome === 'sent') sent += 1;
        if (outcome === 'gone') gone.push(phone.endpoint);
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, worker));
    if (gone.length > 0) await this.phones.remove(gone);
    if (phones.length > 0) {
      this.log.info({ seq, sent, of: phones.length, gone: gone.length }, 'sent wicket alerts');
    }
  }
}
