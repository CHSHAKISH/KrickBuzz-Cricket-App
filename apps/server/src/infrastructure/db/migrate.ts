import { readdir, readFile } from 'node:fs/promises';
import type { Pool } from './pool.js';

/** Same relative depth from both src/ and dist/. */
const MIGRATIONS_DIR = new URL('../../../migrations/', import.meta.url);

/** Any fixed number works; it only has to be the same in every process. */
const MIGRATION_LOCK = 7_264_511;

/**
 * Applies new migration files in name order and returns their names.
 * Everything runs in one transaction behind a lock, so two servers starting
 * together cannot clash and a failed migration leaves nothing half-done.
 */
export async function migrate(pool: Pool): Promise<string[]> {
  const files = (await readdir(MIGRATIONS_DIR)).filter((name) => name.endsWith('.sql')).sort();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock($1)', [MIGRATION_LOCK]);
    await client.query(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
         name text PRIMARY KEY,
         applied_at timestamptz NOT NULL DEFAULT now()
       )`,
    );
    const { rows } = await client.query<{ name: string }>('SELECT name FROM schema_migrations');
    const applied = new Set(rows.map(({ name }) => name));
    const pending = files.filter((name) => !applied.has(name));
    for (const name of pending) {
      await client.query(await readFile(new URL(name, MIGRATIONS_DIR), 'utf8'));
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
    }
    await client.query('COMMIT');
    return pending;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
