import type { AlertSubscription } from '@krikbuzz/shared';
import type { AlertRepository } from '../../application/ports.js';
import type { Pool } from './pool.js';

interface PhoneRow {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export class PostgresAlertRepository implements AlertRepository {
  constructor(private readonly pool: Pool) {}

  async save(
    matchId: string,
    run: number,
    { endpoint, keys }: AlertSubscription,
    max: number,
  ): Promise<boolean> {
    // `last_sent_at` stays, so turning alerts off and on does not bring them sooner.
    const { rowCount } = await this.pool.query(
      `INSERT INTO push_subscriptions (endpoint, match_id, run, p256dh, auth)
       SELECT $1, $2, $3, $4, $5
       WHERE (SELECT count(*) FROM push_subscriptions WHERE match_id = $2 AND run = $3) < $6
       ON CONFLICT (endpoint) DO UPDATE
         SET match_id = EXCLUDED.match_id, run = EXCLUDED.run,
             p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`,
      [endpoint, matchId, run, keys.p256dh, keys.auth, max],
    );
    return rowCount === 1;
  }

  async remove(endpoints: readonly string[]): Promise<void> {
    await this.pool.query('DELETE FROM push_subscriptions WHERE endpoint = ANY($1)', [endpoints]);
  }

  async removeBefore(matchId: string, run: number): Promise<void> {
    await this.pool.query('DELETE FROM push_subscriptions WHERE match_id = $1 AND run < $2', [
      matchId,
      run,
    ]);
  }

  async claimDue(matchId: string, run: number, gapMs: number): Promise<AlertSubscription[]> {
    const { rows } = await this.pool.query<PhoneRow>(
      `UPDATE push_subscriptions SET last_sent_at = now()
       WHERE match_id = $1 AND run = $2
         AND (last_sent_at IS NULL OR last_sent_at <= now() - $3::interval)
       RETURNING endpoint, p256dh, auth`,
      [matchId, run, `${gapMs} milliseconds`],
    );
    return rows.map(({ endpoint, p256dh, auth }) => ({ endpoint, keys: { p256dh, auth } }));
  }
}
