import type { SimulatorLease } from '../../application/ports.js';
import type { Pool } from './pool.js';

export class PostgresSimulatorLease implements SimulatorLease {
  constructor(private readonly pool: Pool) {}

  /** Uses the database clock, so servers with different clocks still agree. */
  async acquire(matchId: string, holder: string, ttlMs: number): Promise<boolean> {
    const { rowCount } = await this.pool.query(
      `INSERT INTO simulator_lease (match_id, holder, expires_at)
       VALUES ($1, $2, now() + $3::int * interval '1 millisecond')
       ON CONFLICT (match_id) DO UPDATE
         SET holder = EXCLUDED.holder, expires_at = EXCLUDED.expires_at
         WHERE simulator_lease.holder = EXCLUDED.holder OR simulator_lease.expires_at < now()`,
      [matchId, holder, ttlMs],
    );
    return rowCount === 1;
  }

  async release(matchId: string, holder: string): Promise<void> {
    await this.pool.query('DELETE FROM simulator_lease WHERE match_id = $1 AND holder = $2', [
      matchId,
      holder,
    ]);
  }
}
