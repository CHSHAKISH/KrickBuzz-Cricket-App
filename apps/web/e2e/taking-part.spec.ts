import { expect, test } from '@playwright/test';
import { newAccount, openMatch, signUp } from './helpers.js';

test('sign up, predict an over, log out and log in again', async ({ page }) => {
  await openMatch(page);
  await page.getByRole('link', { name: 'Log in to predict' }).click();
  await page.getByRole('link', { name: 'Create an account' }).click();
  const account = await signUp(page);

  await page
    .getByRole('group', { name: 'Runs in this over' })
    .getByRole('button', { name: /6-10/ })
    .click();
  const placed = page.getByText('Your guess is in. It cannot be changed.');
  // An over can start in the moment of the tap. Then the next one is open.
  const locked = page.getByRole('alert').filter({ hasText: /started|locked/i });
  await expect(placed.or(locked)).toBeVisible();

  await page.getByRole('button', { name: `Log out ${account.name}` }).click();
  await page.getByRole('link', { name: 'Log in', exact: true }).click();
  await page.getByLabel('Email').fill(account.email);
  await page.getByLabel('Password', { exact: true }).fill('not the password');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('alert')).not.toBeEmpty();
  await page.getByLabel('Password', { exact: true }).fill(account.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('button', { name: `Log out ${account.name}` })).toBeVisible();
});

test('a chat message appears on the phone of another fan', async ({ page, browser }) => {
  const other = await browser.newPage();
  await openMatch(other, '/chat');
  await signUp(page, newAccount('Asha'), '/chat');
  const text = `What a catch ${Date.now()}`;
  await page.getByLabel('Your message').fill(text);
  await page.getByRole('button', { name: 'Send' }).click();

  await expect(other.getByRole('list', { name: /Messages/ })).toContainText(text);
  await expect(other.getByRole('link', { name: 'Log in to write' })).toBeVisible();
  await other.close();
});

test('abuse is not sent, and the fan learns why', async ({ page }) => {
  await signUp(page, newAccount(), '/chat');
  await page.getByLabel('Your message').fill('you are a bastard');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText(/Your message was not sent/)).toBeVisible();
  await expect(page.getByLabel('Your message')).toHaveValue('you are a bastard');
});

test('a question gets an answer from the match', async ({ page }) => {
  await openMatch(page, '/ask');
  await page.getByRole('button', { name: 'What is the run rate?' }).click();
  await expect(page.getByRole('list', { name: /Your questions/ })).toContainText(
    /\d+(\.\d+)? runs an over/,
  );
});

test('the leaderboard has both views', async ({ page }) => {
  await page.goto('/leaderboard');
  await expect(page.getByRole('heading', { name: 'Leaderboard' })).toBeVisible();
  const thisMatch = page.getByRole('button', { name: 'This match' });
  await thisMatch.click();
  await expect(thisMatch).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('alert')).toBeHidden();
});
