import { AxeBuilder } from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { signUp } from './helpers.js';

const PAGES = ['/', '/scorecard', '/chat', '/ask', '/leaderboard', '/login', '/signup'];

for (const colorScheme of ['light', 'dark'] as const) {
  test(`every page passes the automatic check in the ${colorScheme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    for (const path of PAGES) {
      await page.goto(path);
      await page.getByRole('heading', { level: 1 }).first().waitFor();
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(
        violations.map(({ id, nodes }) => ({
          id,
          where: nodes.map(({ target, any }) => ({ target, data: any[0]?.data as unknown })),
        })),
        path,
      ).toEqual([]);
    }
  });
}

// 320 px is also what a 1280 px wide screen has left at 400% zoom.
test('no page is wider than the smallest phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  for (const path of PAGES) {
    await page.goto(path);
    await page.getByRole('heading', { level: 1 }).first().waitFor();
    const extra = await page.evaluate(() => {
      const { scrollWidth, clientWidth } = document.documentElement;
      return scrollWidth - clientWidth;
    });
    expect(extra, path).toBeLessThanOrEqual(0);
  }
});

test('everything can be done with the keyboard', async ({ page }) => {
  await signUp(page);
  await page.goto('/');
  await page.getByRole('region', { name: 'Score' }).waitFor();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('main')).toBeFocused();

  // On from there to the three boxes of the prediction, and into one.
  const box = page.getByRole('button', { name: /0-5/ });
  for (let count = 0; count < 8; count += 1) {
    if (await box.evaluate((element) => element === document.activeElement)) break;
    await page.keyboard.press('Tab');
  }
  await expect(box).toBeFocused();
  const outline = await box.evaluate((element) => getComputedStyle(element).outlineStyle);
  expect(outline).not.toBe('none');

  const ask = page.getByRole('navigation').getByRole('link', { name: 'Ask' });
  await ask.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Ask the match' })).toBeVisible();
  await expect(page.locator('main')).toBeFocused();
});
