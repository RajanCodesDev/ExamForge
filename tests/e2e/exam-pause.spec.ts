import { expect, test } from '@playwright/test';
import {
  account,
  importDefinition,
  makeDefinition,
  register,
  waitForSaved,
} from './support';

/**
 * Pausing must be a persisted state, not a UI-only overlay: answers are flushed, the
 * timer freezes across a full reload, and resuming continues on the same question.
 */
test('pauses a mid-exam attempt across a reload and resumes it', async ({ page }) => {
  test.setTimeout(90_000);
  const user = account('e2e.pause');
  const definition = makeDefinition({
    id: 'e2e-pause',
    title: 'E2E Pause Paper',
    version: 1,
    durationSeconds: 120,
  });

  await register(page, user);
  await importDefinition(page, definition);
  await page.getByRole('link', { name: 'View imported test' }).click();
  await page.getByRole('button', { name: 'Start test' }).click();
  await expect(page.getByText(/^Question 1 of 8$/)).toBeVisible();

  await page
    .getByRole('radiogroup', { name: 'Answer options' })
    .getByRole('radio')
    .nth(1)
    .check();
  await waitForSaved(page);

  await page.getByRole('button', { name: 'Pause exam', exact: true }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog.getByRole('heading', { name: 'Pause this exam?' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Pause exam' }).click();

  await expect(page.getByRole('heading', { name: 'Exam paused' })).toBeVisible();
  const pausedTimer = page.getByRole('timer', { name: 'Time remaining while paused' });
  const frozen = await pausedTimer.textContent();
  expect(frozen).toMatch(/^\d{2}:\d{2}$/);

  // The clock is stored, not counted: waiting and reloading cannot consume exam time.
  await page.waitForTimeout(2_500);
  await expect(pausedTimer).toHaveText(frozen ?? '');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Exam paused' })).toBeVisible();
  await expect(pausedTimer).toHaveText(frozen ?? '');

  await page.getByRole('button', { name: 'Resume exam' }).click();
  await expect(page.getByText(/^Question 1 of 8$/)).toBeVisible();
  await expect(
    page.getByRole('radiogroup', { name: 'Answer options' }).getByRole('radio').nth(1),
  ).toBeChecked();

  const runningTimer = page.getByRole('timer', { name: 'Time remaining' });
  const resumed = await runningTimer.textContent();
  await page.waitForTimeout(1_500);
  await expect(runningTimer).not.toHaveText(resumed ?? '');

  // Leaving while paused keeps the resume point on the dashboard.
  await page.getByRole('button', { name: 'Pause exam', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Pause exam' }).click();
  await page.getByRole('button', { name: 'Save & leave' }).click();
  await expect(page.getByRole('heading', { name: `Welcome back, ${user.username}` })).toBeVisible();
  const resumeCard = page.getByText('Resume an interrupted attempt');
  await expect(resumeCard).toBeVisible();
  await expect(page.getByText('Paused', { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByText('Paused', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Resume', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Exam paused' })).toBeVisible();
  await page.getByRole('button', { name: 'Resume exam' }).click();
  await expect(page.getByText(/^Question 1 of 8$/)).toBeVisible();
});
