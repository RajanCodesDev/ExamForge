import { expect, test } from '@playwright/test';
import { account, register } from './support';

test('keeps the theme and exposes the mobile navigation', async ({ page }) => {
  await register(page, account('e2e.responsive'));

  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await page.getByRole('radio', { name: /^Dark/ }).check();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/dark/);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Open navigation' }).click();
  const dialog = page.getByRole('dialog', { name: 'Navigation' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('link', { name: 'Test library' }).click();
  await expect(page.getByRole('heading', { name: 'Test library' })).toBeVisible();
  await expect(dialog).toBeHidden();
});
