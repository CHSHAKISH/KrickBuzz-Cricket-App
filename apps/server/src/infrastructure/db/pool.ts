import { readFileSync } from 'node:fs';
import pg from 'pg';
import type { Logger } from '../logger.js';

/** Same relative depth from both src/ and dist/. */
const CA_FILE = new URL('../../../certs/database-ca.crt', import.meta.url);

export type Pool = pg.Pool;

export interface PoolOptions {
  connectionString: string;
  logger: Logger;
  /** `verify` encrypts and checks that the server really is our database. */
  ssl?: 'verify' | 'off';
  /** Lets each test file work inside its own schema. */
  schema?: string;
}

export function createPool({ connectionString, logger, ssl = 'off', schema }: PoolOptions): Pool {
  const pool = new pg.Pool({
    connectionString: withoutSslOptions(connectionString),
    ssl: ssl === 'verify' && { ca: readFileSync(CA_FILE, 'utf8'), rejectUnauthorized: true },
    max: 5,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
    statement_timeout: 10_000,
    // Counted on our side, so a network that goes silent cannot freeze the match.
    query_timeout: 12_000,
    ...(schema === undefined ? {} : { options: `-c search_path=${schema}` }),
  });
  // Without a listener, a dropped idle connection would crash the whole process.
  pool.on('error', (err) => {
    logger.error({ err }, 'idle database connection failed');
  });
  return pool;
}

/** Options such as `?sslmode=no-verify` would silently replace the check above. */
function withoutSslOptions(connectionString: string): string {
  const url = new URL(connectionString);
  for (const name of [...url.searchParams.keys()]) {
    if (name.startsWith('ssl') || name === 'uselibpqcompat') url.searchParams.delete(name);
  }
  return url.href;
}
