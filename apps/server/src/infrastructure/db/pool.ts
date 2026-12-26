import pg from 'pg';
import type { Logger } from '../logger.js';

export type Pool = pg.Pool;

export interface PoolOptions {
  connectionString: string;
  logger: Logger;
  /** Lets each test file work inside its own schema. */
  schema?: string;
}

export function createPool({ connectionString, logger, schema }: PoolOptions): Pool {
  const pool = new pg.Pool({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
    statement_timeout: 10_000,
    ...(schema === undefined ? {} : { options: `-c search_path=${schema}` }),
  });
  // Without a listener, a dropped idle connection would crash the whole process.
  pool.on('error', (err) => {
    logger.error({ err }, 'idle database connection failed');
  });
  return pool;
}
