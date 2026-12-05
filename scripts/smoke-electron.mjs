/* global window */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import Database from 'better-sqlite3';

const executablePath = path.resolve(
  process.env.EXAMFORGE_EXE ?? 'release/win-unpacked/ExamForge.exe',
);
const userData = path.resolve(
  process.env.EXAMFORGE_USER_DATA ??
    path.join(os.tmpdir(), `examforge-electron-smoke-${process.pid}`),
);

if (!fs.existsSync(executablePath)) throw new Error(`Executable not found: ${executablePath}`);
if (!userData.toLowerCase().includes('examforge-electron-smoke')) {
  throw new Error('Refusing to delete a user-data directory that is not a smoke-test directory');
}
fs.rmSync(userData, { recursive: true, force: true });
fs.mkdirSync(userData, { recursive: true });

const env = {
  ...process.env,
  EXAMFORGE_USER_DATA: userData,
  NODE_ENV: 'production',
};

const sample = fs.readFileSync('public/samples/sample-general-knowledge.json', 'utf8');
const results = [];

function record(step, detail = '') {
  results.push({ step, detail });
  console.log(`PASS ${step}${detail ? `: ${detail}` : ''}`);
}

async function launch() {
  const app = await electron.launch({ executablePath, env });
  const page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  return { app, page };
}

let { app, page } = await launch();

try {
  await page.getByRole('heading', { name: 'Choose a local profile' }).waitFor({ timeout: 30_000 });
  record('packaged app launches to sign-in');

  const preferences = await app.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0];
    const prefs = window.webContents.getLastWebPreferences();
    return {
      nodeIntegration: prefs.nodeIntegration,
      contextIsolation: prefs.contextIsolation,
      sandbox: prefs.sandbox,
      webSecurity: prefs.webSecurity,
    };
  });
  if (preferences.nodeIntegration || !preferences.contextIsolation || !preferences.sandbox || !preferences.webSecurity) {
    throw new Error(`Unsafe web preferences: ${JSON.stringify(preferences)}`);
  }
  record('renderer isolation is enforced', JSON.stringify(preferences));

  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.setSize(1100, 700);
  });
  await page.waitForTimeout(300);
  const viewport = await page.evaluate(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }));
  if (viewport.width < 800 || viewport.height < 500) {
    throw new Error(`Unexpected viewport after resize: ${JSON.stringify(viewport)}`);
  }
  await page.getByRole('heading', { name: 'Choose a local profile' }).waitFor();
  record('window resizes without losing the rendered app', JSON.stringify(viewport));

  await page.evaluate(() => {
    window.location.hash = '#/register';
  });
  await page.getByRole('heading', { name: 'Create password account' }).waitFor();
  await page.getByLabel('Username').fill('smoke_user');
  await page.getByLabel('Email').fill('smoke@example.com');
  await page.getByLabel('Password', { exact: true }).fill('SmokeTest!2345');
  await page.getByLabel('Confirm password').fill('SmokeTest!2345');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByRole('heading', { name: 'Welcome back, smoke_user' }).waitFor({ timeout: 30_000 });
  record('local account is created and signed in');

  const dbFile = path.join(userData, 'examforge.sqlite');
  if (!fs.existsSync(dbFile)) throw new Error(`SQLite database missing at ${dbFile}`);
  const database = new Database(dbFile, { readonly: true });
   const role = database.prepare('SELECT role FROM users WHERE username = ?').get('smoke_user');
   if (role?.role !== 'student') throw new Error(`Local account role was ${role?.role}`);
   const hash = database.prepare('SELECT password_hash FROM users WHERE username = ?').get('smoke_user');
  if (!String(hash?.password_hash ?? '').startsWith('pbkdf2')) {
    throw new Error('Password was not stored as a PBKDF2 hash');
  }
  database.close();
  record('database is in the isolated user-data directory', dbFile);
   record('local account role and password hash are persisted');

  await page.getByRole('link', { name: 'Import tests', exact: true }).click();
  await page.getByRole('heading', { name: 'Import a test' }).waitFor({ timeout: 30_000 });
  await page.getByLabel('Or paste JSON').fill(sample);
  await page.getByRole('button', { name: 'Validate and preview' }).click();
  await page.getByText('General Knowledge Sampler').first().waitFor({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Import test' }).click();
  await page.getByText('Import complete').first().waitFor({ timeout: 30_000 });
  record('versioned JSON import validates and writes');

  await page.getByRole('link', { name: 'Test library', exact: true }).click();
  await page.getByRole('heading', { name: 'Test library' }).waitFor({ timeout: 30_000 });
  await page.getByRole('link', { name: 'Details' }).first().click();
  await page
    .getByRole('heading', { name: 'General Knowledge Sampler' })
    .first()
    .waitFor({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Start test' }).click();
  await page.getByRole('button', { name: 'Submit test' }).first().waitFor({ timeout: 30_000 });
  await page.locator('input[type="radio"]').first().check();
  await page.waitForTimeout(500);
  record('exam starts with a persisted attempt');

  await page.getByRole('button', { name: 'Submit test' }).first().click();
  await page.getByRole('button', { name: 'Submit final attempt' }).click();
  await page.getByRole('heading', { name: 'Result and review' }).waitFor({ timeout: 30_000 });
  const resultUrl = page.url();
  record('manual submission reaches the result page', resultUrl);

  await app.close();

  const verify = new Database(dbFile, { readonly: true });
  const userCount = verify.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  const testCount = verify.prepare('SELECT COUNT(*) AS count FROM tests').get().count;
  const attempt = verify.prepare('SELECT status FROM test_attempts LIMIT 1').get();
  const resultCount = verify.prepare('SELECT COUNT(*) AS count FROM attempt_results').get().count;
  const answerCount = verify.prepare('SELECT COUNT(*) AS count FROM attempt_answers').get().count;
  verify.close();
  if (userCount !== 1 || testCount !== 1 || attempt?.status !== 'submitted' || resultCount !== 1 || answerCount < 1) {
    throw new Error(
      `Unexpected persisted state: users=${userCount} tests=${testCount} status=${attempt?.status} results=${resultCount} answers=${answerCount}`,
    );
  }
  record(
    'SQLite persisted the test, attempt, answer, and result',
    `users=${userCount} tests=${testCount} results=${resultCount} answers=${answerCount}`,
  );

  ({ app, page } = await launch());
  await page.getByRole('heading', { name: 'Welcome back, smoke_user' }).waitFor({ timeout: 30_000 });
  record('session is restored after a full restart');

  await page
    .getByRole('complementary')
    .getByRole('link', { name: 'Attempt history', exact: true })
    .click();
  await page.getByRole('heading', { name: 'Attempt history' }).waitFor({ timeout: 30_000 });
  await page.getByRole('table').getByText('Submitted', { exact: true }).waitFor({
    timeout: 30_000,
  });
  record('restart keeps the submitted attempt visible in history');

  await app.close();
  console.log(`\nElectron smoke test passed (${results.length} checks).`);
  console.log(`Artifact: ${executablePath}`);
  console.log(`Isolated user data: ${userData}`);
} catch (error) {
  await app.close().catch(() => {});
  console.error('\nElectron smoke test failed.');
  console.error(error);
  process.exitCode = 1;
}
