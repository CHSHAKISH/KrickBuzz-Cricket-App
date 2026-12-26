import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '../src/infrastructure/db/migrate.js';
import { createTestDatabase, type TestDatabase } from './database.js';

let db: TestDatabase;
beforeAll(async () => {
  db = await createTestDatabase();
});
afterAll(() => db.drop());

describe('migrate', () => {
  it('applies each migration once, even when two servers start together', async () => {
    const results = await Promise.all([migrate(db.pool), migrate(db.pool)]);

    expect(results.flat()).toContain('001_matches_and_balls.sql');
    expect(new Set(results.flat()).size).toBe(results.flat().length);
    expect(await migrate(db.pool)).toEqual([]);
  });

  it('creates the demo match', async () => {
    const { rows } = await db.pool.query('SELECT id, last_seq, current_run FROM matches');

    expect(rows).toEqual([{ id: 'demo', last_seq: 0, current_run: 1 }]);
  });
});
