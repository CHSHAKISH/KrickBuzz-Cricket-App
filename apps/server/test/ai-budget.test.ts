import { afterAll, beforeAll, expect, it } from 'vitest';
import { PostgresAiBudget } from '../src/infrastructure/db/ai-budget-repository.js';
import { migrate } from '../src/infrastructure/db/migrate.js';
import { createTestDatabase, type TestDatabase } from './database.js';

let db: TestDatabase;
beforeAll(async () => {
  db = await createTestDatabase();
  await migrate(db.pool);
});
afterAll(() => db.drop());

it('never goes over the limit, even when many calls arrive at once', async () => {
  // Two servers with the same database.
  const [one, two] = [new PostgresAiBudget(db.pool), new PostgresAiBudget(db.pool)];
  const answers = await Promise.all(
    Array.from({ length: 30 }, (_, i) => (i % 2 === 0 ? one : two).take('ask', 'model', 7)),
  );

  expect(answers.filter(Boolean)).toHaveLength(7);
});

it('counts each purpose and model separately, and starts again the next day', async () => {
  const budget = new PostgresAiBudget(db.pool);
  expect(await budget.take('summary', 'a', 1)).toBe(true);
  expect(await budget.take('summary', 'a', 1)).toBe(false);
  expect(await budget.take('summary', 'b', 1)).toBe(true);
  expect(await budget.take('moderation', 'a', 1)).toBe(true);
  expect(await budget.take('moderation', 'c', 0)).toBe(false);

  await db.pool.query('UPDATE ai_usage SET day = day - 1');
  expect(await budget.take('summary', 'a', 1)).toBe(true);
});
