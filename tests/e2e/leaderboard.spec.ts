import { expect, test } from '@playwright/test';
import {
  account,
  answerSampleCorrectly,
  importDefinition,
  makeDefinition,
  nav,
  register,
  signIn,
  signOut,
  startTest,
  submitAttempt,
} from './support';

test('ranks one best result per account and filters by test', async ({ page }) => {
  test.setTimeout(120_000);
  const admin = account('e2e.rank.admin');
  const first = account('e2e.rank.one');
  const second = account('e2e.rank.two');
  const definition = makeDefinition({
    id: 'e2e-ranking',
    title: 'Leaderboard Paper',
    version: 1,
  });

  await register(page, admin);
  await importDefinition(page, definition);
  await signOut(page);

  await register(page, first);
  // With Global Library removed, each profile imports the test it attempts.
  await importDefinition(page, definition);
  await startTest(page, definition.title);
  await answerSampleCorrectly(page);
  await submitAttempt(page);
  await expect(page.getByText('16 / 16 marks')).toBeVisible();
  await page.goto('/#/');
  await expect(page.getByRole('heading', { name: `Welcome back, ${first.username}` })).toBeVisible();
  await signOut(page);

  await register(page, second);
  await importDefinition(page, definition);
  await startTest(page, definition.title);
  await submitAttempt(page);
  await expect(page.getByText('0 / 16 marks')).toBeVisible();
  await page.goto('/#/');
  await expect(page.getByRole('heading', { name: `Welcome back, ${second.username}` })).toBeVisible();
  await signOut(page);

  await signIn(page, admin.username, admin.password);
  await nav(page, 'Leaderboard');
  await expect(page.getByRole('heading', { name: 'Leaderboard' })).toBeVisible();

  const rows = page.locator('tbody tr');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText(first.username);
  await expect(rows.nth(0)).toContainText('100%');
  await expect(rows.nth(0)).toContainText('16 / 16');
  await expect(rows.nth(1)).toContainText(second.username);
  await expect(rows.nth(1)).toContainText('0%');
  await expect(rows.nth(1)).toContainText('0 / 16');

  await page.getByLabel('Test', { exact: true }).selectOption({ label: definition.title });
  await page.getByLabel('Rank by').selectOption('score');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('16 / 16');

  await page.getByLabel('Subject', { exact: true }).selectOption('General Knowledge');
  await expect(rows).toHaveCount(2);

  await page.getByRole('textbox', { name: 'From', exact: true }).fill('2099-01-01');
  await expect(page.getByText('No ranked results yet')).toBeVisible();
});
