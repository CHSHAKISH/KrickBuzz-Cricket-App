import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';

export interface Account {
  name: string;
  email: string;
  password: string;
}
export const newAccount = (name = 'Browser Test'): Account => ({
  name,
  email: `browser-${randomUUID()}@example.com`,
  password: 'browser-test-password',
});

export const openMatch = async (page: Page, path = '/'): Promise<void> => {
  await page.goto(path);
  await expect(page.getByRole('region', { name: 'Score' })).toBeVisible();
};

export async function signUp(page: Page, account = newAccount(), next = '/'): Promise<Account> {
  await page.goto(`/signup?next=${next}`);
  await page.getByLabel('Name').fill(account.name);
  await page.getByLabel('Email').fill(account.email);
  await page.getByLabel('Password', { exact: true }).fill(account.password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('button', { name: `Log out ${account.name}` })).toBeVisible();
  return account;
}

/** The balls on the phone, oldest first. */
export async function savedSeqs(page: Page): Promise<number[]> {
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  return page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem('krikbuzz.match.demo') ?? 'null') as {
      current: { balls: { seq: number }[] };
    } | null;
    return saved?.current.balls.map(({ seq }) => seq) ?? [];
  });
}
