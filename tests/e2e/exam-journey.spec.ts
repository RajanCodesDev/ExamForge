import { expect, test } from '@playwright/test';
import {
  account,
  importDefinition,
  makeDefinition,
  nav,
  register,
  saveAndNext,
  submitAttempt,
  waitForSaved,
} from './support';

/**
 * The acceptance journey is deliberately split into eighteen named steps so a failure
 * points at the exact user-visible milestone. It covers accounts, import, all six
 * renderers, keyboard flow, reload persistence, leave/resume, scoring, review, history,
 * profile, and the local leaderboard.
 */
test('@journey completes the 18-step exam lifecycle across all six renderers', async ({ page }) => {
  test.setTimeout(120_000);
  const admin = account('e2e.journey');
  const definition = makeDefinition({
    id: 'e2e-journey',
    title: 'E2E Journey Paper',
    version: 1,
  });

  await test.step('01 register the first admin account', async () => {
    await register(page, admin);
    await expect(page.getByText('admin', { exact: true }).first()).toBeVisible();
  });

  await test.step('02 import the versioned eight-question paper', async () => {
    await importDefinition(page, definition);
    await page.getByRole('link', { name: 'View imported test' }).click();
    await expect(page.getByRole('heading', { name: definition.title })).toBeVisible();
    await expect(page.getByText('Version 1', { exact: true }).first()).toBeVisible();
  });

  await test.step('03 start a fresh attempt', async () => {
    await page.getByRole('button', { name: 'Start test' }).click();
    await expect(page.getByText(/^Question 1 of 8$/)).toBeVisible();
  });

  await test.step('04 answer the single-choice question', async () => {
    await page
      .getByRole('radiogroup', { name: 'Answer options' })
      .getByRole('radio')
      .nth(1)
      .check();
    await saveAndNext(page);
  });

  await test.step('05 answer the multiple-choice question', async () => {
    await page.getByRole('checkbox').nth(0).check();
    await page.getByRole('checkbox').nth(2).check();
    await saveAndNext(page);
  });

  await test.step('06 answer the true/false question', async () => {
    await page
      .getByRole('radiogroup', { name: 'Answer options' })
      .getByRole('radio')
      .nth(0)
      .check();
    await waitForSaved(page);
  });

  await test.step('07 reload and confirm the answer and index persisted', async () => {
    await page.reload();
    await expect(page.getByText(/^Question 3 of 8$/)).toBeVisible();
    await expect(
      page.getByRole('radiogroup', { name: 'Answer options' }).getByRole('radio').nth(0),
    ).toBeChecked();
  });

  await test.step('08 navigate forward with the keyboard', async () => {
    await page.keyboard.press('ArrowRight');
    await expect(page.getByText(/^Question 4 of 8$/)).toBeVisible();
  });

  await test.step('09 answer the assertion/reason question', async () => {
    await page
      .getByRole('radiogroup', { name: 'Answer options' })
      .getByRole('radio')
      .nth(0)
      .check();
    await waitForSaved(page);
  });

  await test.step('10 leave the exam without submitting', async () => {
    await page.getByRole('button', { name: 'Save and leave the exam' }).click();
    await expect(page.getByRole('heading', { name: `Welcome back, ${admin.username}` })).toBeVisible();
  });

  await test.step('11 resume the interrupted attempt', async () => {
    await expect(page.getByText('Resume an interrupted attempt')).toBeVisible();
    await page.getByRole('link', { name: 'Resume', exact: true }).click();
    await expect(page.getByText(/^Question 4 of 8$/)).toBeVisible();
    await expect(
      page.getByRole('radiogroup', { name: 'Answer options' }).getByRole('radio').nth(0),
    ).toBeChecked();
    await page.getByRole('button', { name: 'Save & Next' }).click();
    await expect(page.getByText(/^Question 5 of 8$/)).toBeVisible();
  });

  await test.step('12 answer the match-the-following question', async () => {
    await page.getByRole('combobox', { name: 'Match for india' }).selectOption('new-delhi');
    await page.getByRole('combobox', { name: 'Match for japan' }).selectOption('tokyo');
    await page.getByRole('combobox', { name: 'Match for france' }).selectOption('paris');
    await page.getByRole('combobox', { name: 'Match for australia' }).selectOption('canberra');
    await saveAndNext(page);
  });

  await test.step('13 answer the ordering question', async () => {
    await page.getByRole('button', { name: 'Move evaporation down' }).click();
    await page.getByRole('button', { name: 'Move evaporation up' }).click();
    await saveAndNext(page);
  });

  await test.step('14 answer the Hindi single-choice question', async () => {
    await page
      .getByRole('radiogroup', { name: 'Answer options' })
      .getByRole('radio')
      .nth(1)
      .check();
    await saveAndNext(page);
  });

  await test.step('15 answer and mark the final multiple-choice question', async () => {
    await page.getByRole('checkbox').nth(0).check();
    await page.getByRole('checkbox').nth(1).check();
    await page.getByRole('checkbox').nth(2).check();
    await page.getByRole('button', { name: 'Mark for review' }).click();
    await waitForSaved(page);
  });

  await test.step('16 submit manually and verify the immutable score', async () => {
    await submitAttempt(page);
    await expect(page.getByRole('heading', { name: 'Result and review' })).toBeVisible();
    await expect(page.getByText('16 / 16 marks')).toBeVisible();
    await expect(page.getByText('Passed', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('8 correct')).toBeVisible();
  });

  await test.step('17 filter the review and open it again from history', async () => {
    await page.getByRole('tab', { name: /Marked/ }).click();
    await expect(page.getByText('Marked', { exact: true })).toBeVisible();
    await expect(page.getByText('Multiple choice').first()).toBeVisible();

    await page.getByRole('tab', { name: /All/ }).click();
    await page.getByRole('link', { name: 'Attempt history' }).click();
    await expect(page.getByRole('heading', { name: 'Attempt history' })).toBeVisible();
    const row = page.getByRole('row', { name: /E2E Journey Paper/ });
    await expect(row).toContainText('Submitted');
    await expect(row).toContainText('16 / 16');
    await row.getByRole('link', { name: 'Review' }).click();
    await expect(page.getByRole('heading', { name: 'Result and review' })).toBeVisible();
  });

  await test.step('18 verify profile metrics and the local leaderboard', async () => {
    await page.getByRole('link', { name: 'Attempt history' }).click();
    await expect(page.getByRole('heading', { name: 'Attempt history' })).toBeVisible();
    await nav(page, 'Profile');
    await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible();
    await expect(page.getByText('Tests completed', { exact: true })).toBeVisible();
    await expect(page.getByText('Total attempts', { exact: true })).toBeVisible();
    await expect(page.getByText('100%').first()).toBeVisible();

    await nav(page, 'Leaderboard');
    await expect(page.getByRole('heading', { name: 'Leaderboard' })).toBeVisible();
    const leaderRow = page.getByRole('row', { name: new RegExp(admin.username) });
    await expect(leaderRow).toContainText('1');
    await expect(leaderRow).toContainText('100%');
  });
});
