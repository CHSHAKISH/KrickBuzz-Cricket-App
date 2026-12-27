import type { AiBudget, AiPurpose } from '../../application/ai/ports.js';
import type { Pool } from './pool.js';

export class PostgresAiBudget implements AiBudget {
  constructor(private readonly pool: Pool) {}

  /** One statement, so simultaneous calls can never go over the limit together. */
  async take(purpose: AiPurpose, model: string, limit: number): Promise<boolean> {
    if (limit < 1) return false;
    const { rowCount } = await this.pool.query(
      `INSERT INTO ai_usage AS u (day, purpose, model, calls)
       VALUES ((now() AT TIME ZONE 'utc')::date, $1, $2, 1)
       ON CONFLICT (day, purpose, model) DO UPDATE SET calls = u.calls + 1 WHERE u.calls < $3`,
      [purpose, model, limit],
    );
    return rowCount === 1;
  }
}
