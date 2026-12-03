import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { expect, test } from '@playwright/test';
import { account, importDefinition, makeDefinition, nav, register } from './support';

test('downloads a complete SQLite backup that reopens with app data intact', async ({ page }) => {
  const admin = account('e2e.backup');
  const definition = makeDefinition({
    id: 'e2e-backup',
    title: 'Backup Paper',
    version: 1,
  });

  await register(page, admin);
  await importDefinition(page, definition);
  await nav(page, 'Settings');
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export backup' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^examforge-backup-.*\.sqlite$/);

  const downloadPath = await download.path();
  if (!downloadPath) throw new Error('The backup download has no local path');
  const bytes = readFileSync(downloadPath);
  expect(bytes.subarray(0, 16).toString('utf8')).toBe('SQLite format 3\u0000');

  const SQL = await initSqlJs();
  const restored = new SQL.Database(new Uint8Array(bytes));
  try {
    const users = restored.exec('SELECT username, role FROM users');
    expect(users[0]?.values).toEqual([[admin.username, 'student']]);

    const tests = restored.exec('SELECT source_id, title FROM tests');
    expect(tests[0]?.values).toEqual([[definition.id, definition.title]]);

    const versions = restored.exec('SELECT version, question_count FROM test_versions');
    expect(versions[0]?.values).toEqual([[1, 8]]);
  } finally {
    restored.close();
  }
});
