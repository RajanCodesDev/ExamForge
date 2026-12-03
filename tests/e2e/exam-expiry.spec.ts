import { expect, test } from '@playwright/test';
import {
  account,
  importDefinition,
  makeDefinition,
  register,
  waitForSaved,
} from './support';

test('auto-submits exactly once when the persisted deadline expires', async ({ page }) => {
  test.setTimeout(60_000);
  const admin = account('e2e.expiry');
  const definition = makeDefinition(
    {
      id: 'e2e-expiry',
      title: 'Ten Second Paper',
      version: 1,
      durationSeconds: 10,
    },
  );

  await register(page, admin);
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

  await expect(page.getByRole('heading', { name: 'Result and review' })).toBeVisible({
    timeout: 25_000,
  });
  await expect(page.getByText('Submitted by timer')).toBeVisible();
  await expect(page.getByText('2 / 16 marks')).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Result and review' })).toBeVisible();
  await expect(page.getByText('Submitted by timer')).toBeVisible();
  await expect(page.getByText('2 / 16 marks')).toBeVisible();
});

