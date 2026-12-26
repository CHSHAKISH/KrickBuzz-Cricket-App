import { randomUUID } from 'node:crypto';
import { createLogger } from '../src/infrastructure/logger.js';
import { createPool, type Pool } from '../src/infrastructure/db/pool.js';

const connectionString =
  process.env.TEST_DATABASE_URL ?? 'postgres://krikbuzz:krikbuzz_local@localhost:5432/krikbuzz';

export interface TestDatabase {
  pool: Pool;
  drop: () => Promise<void>;
}

/** An empty, private schema, so test files can run at the same time and never touch dev data. */
export async function createTestDatabase(): Promise<TestDatabase> {
  const schema = `test_${randomUUID().replaceAll('-', '')}`;
  const pool = createPool({ connectionString, logger: createLogger('silent'), schema });
  await pool.query(`CREATE SCHEMA ${schema}`);
  return {
    pool,
    drop: async () => {
      await pool.query(`DROP SCHEMA ${schema} CASCADE`);
      await pool.end();
    },
  };
}
