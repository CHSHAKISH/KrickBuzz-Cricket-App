import { expect, test } from '@playwright/test';
import { openMatch, savedSeqs } from './helpers.js';

test('the score moves by itself, ball after ball', async ({ page }) => {
  await openMatch(page);
  const before = (await savedSeqs(page)).at(-1) ?? 0;
  await expect.poll(async () => (await savedSeqs(page)).at(-1)).toBeGreaterThanOrEqual(before + 2);
  await expect(page.getByRole('region', { name: 'Ball by ball' })).toContainText(/ to /);
});

test('a fan who loses the network sees every missed ball afterwards', async ({ page, context }) => {
  await openMatch(page);
  const before = (await savedSeqs(page)).at(-1) ?? 0;
  await context.setOffline(true);
  await expect(page.getByText(/You are offline/)).toBeVisible();
  await page.waitForTimeout(6_000);
  await context.setOffline(false);
  await expect(page.getByText(/You are offline/)).toBeHidden();
  await expect.poll(async () => (await savedSeqs(page)).at(-1)).toBeGreaterThanOrEqual(before + 3);

  const seqs = await savedSeqs(page);
  expect(seqs).toEqual(seqs.map((_, index) => (seqs[0] ?? 0) + index));
});

test('the scorecard opens without a network and says how old it is', async ({ page, context }) => {
  await openMatch(page, '/scorecard');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  const batting = page.getByRole('table').first();
  await expect(batting).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText(/No connection. This is the match as you saw it/)).toBeVisible();
  await expect(batting).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText(/No connection/)).toBeHidden();
});

test('an address that does not exist leads back to the match', async ({ page }) => {
  await page.goto('/nothing-here');
  await page.getByRole('link', { name: 'Go to the live match' }).click();
  await expect(page.getByRole('region', { name: 'Score' })).toBeVisible();
});
