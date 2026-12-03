import fs from 'node:fs';
import path from 'node:path';
import { _electron as electron } from 'playwright';

const executablePath = path.resolve(process.env.EXAMFORGE_EXE ?? '');
const userData = path.resolve(process.env.EXAMFORGE_USER_DATA ?? '');
const databaseFile = path.join(userData, 'examforge.sqlite');

if (!executablePath || !fs.existsSync(executablePath)) {
  throw new Error('EXAMFORGE_EXE must point to an installed ExamForge executable');
}
if (!userData || !databaseFile.toLowerCase().includes('examforge-electron-smoke')) {
  throw new Error('EXAMFORGE_USER_DATA must point to a disposable smoke-test directory');
}
if (!fs.existsSync(databaseFile)) throw new Error(`Missing database: ${databaseFile}`);

const app = await electron.launch({
  executablePath,
  env: { ...process.env, EXAMFORGE_USER_DATA: userData, NODE_ENV: 'production' },
});

try {
  const page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  await page
    .getByRole('heading', { name: 'Welcome back, smoke_admin' })
    .waitFor({ timeout: 30_000 });
  console.log('PASS installed app restored the existing account after reinstall');

  await page
    .getByRole('complementary')
    .getByRole('link', { name: 'Attempt history', exact: true })
    .click();
  await page.getByRole('heading', { name: 'Attempt history' }).waitFor({ timeout: 30_000 });
  await page.getByRole('table').getByText('Submitted', { exact: true }).waitFor({
    timeout: 30_000,
  });
  console.log('PASS installed app retained the submitted attempt after reinstall');
} finally {
  await app.close();
}
