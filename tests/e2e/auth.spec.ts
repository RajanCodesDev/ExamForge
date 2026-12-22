import { expect, test } from '@playwright/test';
import {
  account,
  attemptSignIn,
  DEFAULT_PASSWORD,
  nav,
  register,
  signIn,
  signOut,
} from './support';

test.describe('profile accounts and authorization', () => {
  // Keep cloud profile snapshots deterministic; these tests cover local account flows.
  test.beforeEach(async ({ page }) => {
    await page.route(/\/rest\/v1\/profile_backups/, async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
        return;
      }
      if (route.request().method() === 'POST') {
        await route.fulfill({ status: 201, contentType: 'application/json', body: '' });
        return;
      }
      await route.fulfill({ status: 204, body: '' });
    });
  });

  test('creates isolated accounts without administrator provisioning', async ({ page }) => {
    const first = account('e2e.first');
    const second = account('e2e.second');

    await register(page, first);

    await expect(page.getByRole('link', { name: 'Import tests' })).toBeVisible();
    await expect(page.getByText('student', { exact: true }).first()).toBeVisible();

    // A reload restores the persisted session instead of asking for credentials again.
    await page.reload();
    await expect(
      page.getByRole('heading', { name: `Welcome back, ${first.username}` }),
    ).toBeVisible();

    await signOut(page);
    await signIn(page, first.email, first.password);
    await expect(
      page.getByRole('heading', { name: `Welcome back, ${first.username}` }),
    ).toBeVisible();
    await signOut(page);

    await register(page, second);
    await expect(page.getByRole('link', { name: 'Import tests' })).toBeVisible();
    await expect(page.getByText('student', { exact: true }).first()).toBeVisible();

    // Import is intentionally available to every authenticated profile.
    await page.goto('/#/import');
    await expect(page.getByRole('heading', { name: 'Import a test' })).toBeVisible();

    await page.reload();
    await expect(page.getByRole('heading', { name: 'Import a test' })).toBeVisible();
  });

  test('rejects duplicate accounts and keeps login errors generic', async ({ page }) => {
    const admin = account('e2e.duplicate');

    await register(page, admin);
    await signOut(page);

    await page.goto('/#/register');
    await page.getByLabel('Username', { exact: true }).fill(admin.username);
    await page.getByLabel('Email', { exact: true }).fill('another@example.test');
    await page.getByLabel('Password', { exact: true }).fill(DEFAULT_PASSWORD);
    await page.getByLabel('Confirm password', { exact: true }).fill(DEFAULT_PASSWORD);
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByRole('alert')).toHaveText('That username is already taken');

    await page.getByLabel('Username', { exact: true }).fill('e2e.unique');
    await page.getByLabel('Email', { exact: true }).fill(admin.email);
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByRole('alert')).toHaveText(
      'An account with those details already exists',
    );

    await attemptSignIn(page, admin.username, 'WrongPassword1!');
    await expect(page.getByRole('alert')).toHaveText('Invalid username or password');

    await attemptSignIn(page, 'missing.account', DEFAULT_PASSWORD);
    await expect(page.getByRole('alert')).toHaveText('Invalid username or password');

    await attemptSignIn(page, admin.username, admin.password);
    await expect(
      page.getByRole('heading', { name: `Welcome back, ${admin.username}` }),
    ).toBeVisible();
  });

  test('changes a password only after verifying the current one', async ({ page }) => {
    const admin = account('e2e.password');
    const newPassword = 'NewExamPass456!';

    await register(page, admin);
    await nav(page, 'Profile');
    await expect(page.getByRole('heading', { name: 'Profile', exact: true })).toBeVisible();

    await page.getByLabel('Current password').fill('WrongPassword1!');
    await page.getByLabel('New password', { exact: true }).fill(newPassword);
    await page.getByLabel('Confirm new password').fill(newPassword);
    await page.getByRole('button', { name: 'Update password' }).click();
    await expect(page.getByRole('alert')).toHaveText('Your current password is incorrect');

    await page.getByLabel('Current password').fill(admin.password);
    await page.getByRole('button', { name: 'Update password' }).click();
    await expect(page.getByText(/Password changed\. Use the new password/)).toBeVisible();

    await signOut(page);
    await attemptSignIn(page, admin.username, admin.password);
    await expect(page.getByRole('alert')).toHaveText('Invalid username or password');

    await attemptSignIn(page, admin.username, newPassword);
    await expect(
      page.getByRole('heading', { name: `Welcome back, ${admin.username}` }),
    ).toBeVisible();
  });
});
