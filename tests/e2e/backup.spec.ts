import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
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
  expect(download.suggestedFilename()).toMatch(/^examforge-backup-.*\.zip$/);

  const downloadPath = await download.path();
  if (!downloadPath) throw new Error('The backup download has no local path');
  const bytes = readFileSync(downloadPath);

  // The backup is now a ZIP archive; verify the magic number and extract database.sqlite.
  expect(bytes.subarray(0, 2).toString('utf8')).toBe('PK'); // ZIP magic

  const zip = await JSZip.loadAsync(bytes);
  const databaseBytes = await zip.file('database.sqlite')?.async('uint8array');
  if (!databaseBytes) throw new Error('The backup ZIP does not contain database.sqlite');

  const SQL = await initSqlJs();
  const restored = new SQL.Database(databaseBytes);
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
