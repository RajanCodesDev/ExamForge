import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import {
  account,
  dismissToasts,
  importDefinition,
  makeDefinition,
  nav,
  register,
  startTest,
  waitForSaved,
} from './support';

test.describe('versioned import, export, and archive', () => {
  test('rejects invalid JSON, duplicate IDs, and empty sections before writing', async ({ page }) => {
    const admin = account('e2e.import.errors');
    await register(page, admin);

    await page.goto('/#/import');
    await expect(page.getByRole('heading', { name: 'Import a test' })).toBeVisible();

    await page.getByLabel('Or paste JSON').fill('{"schemaVersion":');
    await page.getByRole('button', { name: 'Validate and preview' }).click();
    await expect(page.getByRole('alert')).toContainText('Validation failed');
    await expect(page.getByRole('alert')).toContainText(/JSON/i);

    const duplicateIds = makeDefinition({
      id: 'e2e-duplicate-ids',
      title: 'Duplicate IDs paper',
    });
    const section = duplicateIds.sections[0];
    if (!section) throw new Error('The sample has no section');
    const first = section.questions[0];
    const second = section.questions[1];
    if (!first || !second) throw new Error('The sample needs two questions');
    second.id = first.id;

    await page.getByLabel('Or paste JSON').fill(JSON.stringify(duplicateIds));
    await page.getByRole('button', { name: 'Validate and preview' }).click();
    await expect(page.getByRole('alert')).toContainText('Validation failed');
    await expect(page.getByRole('alert')).toContainText(/Duplicate question ID/i);

    const empty = makeDefinition({ id: 'e2e-empty', title: 'Empty paper' });
    const emptySection = empty.sections[0];
    if (!emptySection) throw new Error('The sample has no section');
    emptySection.questions = [];

    await page.getByLabel('Or paste JSON').fill(JSON.stringify(empty));
    await page.getByRole('button', { name: 'Validate and preview' }).click();
    await expect(page.getByRole('alert')).toContainText('Validation failed');
  });

  test('imports once, reports an identical re-import, and keeps one immutable version', async ({ page }) => {
    const admin = account('e2e.import.once');
    const definition = makeDefinition({
      id: 'e2e-once',
      title: 'Imported Once Paper',
      version: 1,
    });

    await register(page, admin);
    await importDefinition(page, definition);
    await page.getByRole('link', { name: 'View imported test' }).click();
    await expect(page.getByRole('heading', { name: definition.title })).toBeVisible();
    const detailUrl = page.url();

    await page.goto('/#/import');
    await page.getByLabel('Or paste JSON').fill(JSON.stringify(definition));
    await page.getByRole('button', { name: 'Validate and preview' }).click();
    await expect(page.getByText('Already imported', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Import test', exact: true })).toBeDisabled();

    await page.goto(detailUrl);
    await expect(page.getByRole('heading', { name: definition.title })).toBeVisible();
    const versionHistory = page.locator('div.rounded-xl').filter({
      has: page.getByRole('heading', { name: 'Version history' }),
    });
    await expect(versionHistory.getByText('Version 1', { exact: true })).toHaveCount(1);
    await expect(versionHistory.getByText('Latest', { exact: true })).toBeVisible();
  });

  test('exports, archives, and restores without deleting history', async ({ page }) => {
    const admin = account('e2e.import.admin');
    const definition = makeDefinition({
      id: 'e2e-archive',
      title: 'Archive and Export Paper',
    });

    await register(page, admin);
    await importDefinition(page, definition);
    await page.getByRole('link', { name: 'View imported test' }).click();
    await expect(page.getByRole('heading', { name: definition.title })).toBeVisible();

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export JSON' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.json$/);
    const downloadPath = await download.path();
    if (!downloadPath) throw new Error('The exported file has no local path');
    const exported = JSON.parse(readFileSync(downloadPath, 'utf8')) as {
      id: string;
      version: number;
    };
    expect(exported.id).toBe(definition.id);
    expect(exported.version).toBe(1);

    // Sonner toasts cover the top-right actions; dismiss them before archiving.
    await dismissToasts(page);

    await page.getByRole('button', { name: 'Archive', exact: true }).click();
    await page.getByRole('button', { name: 'Archive test' }).click();
    await expect(page.getByText('Archived', { exact: true }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Archived' })).toBeDisabled();

    await page.getByRole('button', { name: 'Restore', exact: true }).click();
    await page.getByRole('button', { name: 'Restore test' }).click();
    await expect(page.getByRole('button', { name: 'Start test' })).toBeEnabled();
  });

  test('adds a new version without rewriting an in-progress attempt', async ({ page }) => {
    const admin = account('e2e.import.version');
    const v1 = makeDefinition({ id: 'e2e-versioned', title: 'Versioned Paper', version: 1 });

    await register(page, admin);
    await importDefinition(page, v1);
    await page.getByRole('link', { name: 'View imported test' }).click();
    await startTest(page, v1.title);
    await page.getByRole('radiogroup', { name: 'Answer options' }).getByRole('radio').nth(1).check();
    await waitForSaved(page);
    await page.getByRole('button', { name: 'Save and leave the exam' }).click();
    await expect(page.getByRole('heading', { name: `Welcome back, ${admin.username}` })).toBeVisible();

    const v2 = structuredClone(v1);
    v2.version = 2;
    v2.version = 2;
    const firstQuestion = v2.sections[0]?.questions[0];
    if (!firstQuestion) throw new Error('The sample has no question');
    firstQuestion.prompt = `${firstQuestion.prompt}\n\nUpdated wording for version two.`;

    await importDefinition(page, v2);
    await page.getByRole('link', { name: 'View imported test' }).click();
    const versionHistory = page.locator('div.rounded-xl').filter({
      has: page.getByRole('heading', { name: 'Version history' }),
    });
    await expect(versionHistory.getByText('Version 2', { exact: true })).toHaveCount(1);
    await expect(versionHistory.getByText('Version 1', { exact: true })).toHaveCount(1);
    await expect(versionHistory.getByText('Latest', { exact: true })).toBeVisible();
    await expect(versionHistory.getByText('Historical', { exact: true })).toBeVisible();

    await nav(page, 'Attempt history');
    const attemptRow = page.getByRole('row', { name: /Versioned Paper/ });
    await expect(attemptRow).toContainText('In progress');
    await expect(attemptRow).toContainText('version 1');
  });
});
