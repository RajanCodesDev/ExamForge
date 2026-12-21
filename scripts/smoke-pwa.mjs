/* global location */
import { appendFileSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const baseUrl = process.env.EXAMFORGE_PWA_URL ?? 'http://127.0.0.1:4179';
const sample = readFileSync(
  path.join(process.cwd(), 'public', 'samples', 'sample-general-knowledge.json'),
  'utf8',
);

function pass(name, detail = '') {
  console.log(`PASS ${name}${detail ? ` - ${detail}` : ''}`);
}

async function waitForServiceWorker(page) {
  const ready = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return false;
    await navigator.serviceWorker.ready;
    return Boolean(navigator.serviceWorker.controller);
  });
  if (ready) return true;
  await page.reload();
  return page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    return Boolean(navigator.serviceWorker.controller);
  });
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  try {
    await page.goto(`${baseUrl}/#/register`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: 'Create your local account' }).waitFor();
    await page.locator('#username').fill('pwa-tester');
    await page.locator('#email').fill('pwa@example.test');
    await page.locator('#password').fill('Pwa-Smoke-Pass-1');
    await page.locator('#confirmPassword').fill('Pwa-Smoke-Pass-1');
    await page.getByRole('button', { name: 'Create account' }).click();
    await page.getByText('Welcome back, pwa-tester').waitFor();
    pass('fresh browser account registered on disposable origin');

    if (!(await waitForServiceWorker(page))) {
      throw new Error('Service worker is registered but not controlling the page');
    }
    pass('service worker controls the document');

    const session = await context.newCDPSession(page);
    const manifest = await session.send('Page.getAppManifest');
    if (manifest.errors?.length) {
      throw new Error(`Manifest errors: ${JSON.stringify(manifest.errors)}`);
    }
    const manifestData = JSON.parse(manifest.data ?? '{}');
    if (manifestData.display !== 'standalone' || !manifestData.name) {
      throw new Error(`Unexpected manifest: ${JSON.stringify(manifestData)}`);
    }
    const iconSizes = (manifestData.icons ?? []).map((icon) => `${icon.sizes}:${icon.purpose ?? 'any'}`);
    for (const required of ['192x192:any', '512x512:any', '512x512:maskable']) {
      if (!iconSizes.includes(required)) throw new Error(`Missing icon ${required}`);
    }
    const iconResponses = await Promise.all(
      manifestData.icons.map(async (icon) => {
        const response = await context.request.get(new URL(icon.src, baseUrl).href);
        return { src: icon.src, status: response.status(), type: response.headers()['content-type'] };
      }),
    );
    const broken = iconResponses.filter(
      (icon) => icon.status !== 200 || !String(icon.type).includes('image/png'),
    );
    if (broken.length) throw new Error(`Broken icons: ${JSON.stringify(broken)}`);
    pass('manifest, standalone display, and any/maskable icons validate', iconSizes.join(' '));

    const installability = await session.send('Page.getInstallabilityErrors');
    if (installability.installabilityErrors?.length) {
      throw new Error(`Installability errors: ${JSON.stringify(installability.installabilityErrors)}`);
    }
    pass('Chromium reports no installability errors');

    const second = await context.newPage();
    await second.goto(`${baseUrl}/#/register`, { waitUntil: 'domcontentloaded' });
    await second.getByRole('heading', { name: 'Create your local account' }).waitFor({ timeout: 15000 });
    await second.close();
    pass('second tab opens without a single-writer lock restriction');

    await page.evaluate(() => {
      location.hash = '#/import';
    });
    await page.locator('#test-json').waitFor();
    await page.locator('#test-json').fill(sample);
    await page.getByRole('button', { name: 'Validate and preview' }).click();
    await page.getByText('General Knowledge Sampler').first().waitFor();
    await page.getByRole('button', { name: 'Import test', exact: true }).click();
    await page.getByText('Test imported successfully').waitFor();
    pass('versioned test imported in the PWA');

    await page.evaluate(() => {
      location.hash = '#/tests';
    });
    await page.getByRole('link', { name: 'General Knowledge Sampler' }).click();
    await page.getByRole('button', { name: 'Start test' }).click();
    await page.getByText('Question 1 of 8', { exact: true }).waitFor();
    await page.locator('input[type="radio"]').first().check();
    await page.getByText('1 answered').first().waitFor();
    await page.getByRole('button', { name: 'Save & Next' }).click();
    await page.getByText('Question 2 of 8', { exact: true }).waitFor();
    await page.getByText('All changes stored').waitFor();
    pass('answer and current question persisted through the web driver');

    await page.getByRole('button', { name: 'Save and leave the exam' }).click();
    await page.getByText('Resume an interrupted attempt').waitFor();
    pass('attempt remains resumable after leaving the exam');

    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByText('Welcome back, pwa-tester').waitFor({ timeout: 20000 });
    await page.getByText('Resume an interrupted attempt').waitFor();
    await context.setOffline(false);
    pass('offline reload serves the shell and reads the persisted IndexedDB database');

    appendFileSync(path.join(process.cwd(), 'dist', 'sw.js'), `\n// pwa-smoke-update ${Date.now()}\n`);
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      await registration?.update();
    });
    await page.getByText('A new version of ExamForge is ready.').waitFor({ timeout: 30000 });
    pass('service worker update detected and surfaced to the user');
    await page.getByRole('button', { name: 'Reload' }).click();
    await page.getByText('Welcome back, pwa-tester').waitFor();
    await page.getByText('Resume an interrupted attempt').waitFor();
    pass('post-update reload preserved the account and resumable attempt');

    await page.getByRole('link', { name: 'Resume' }).click();
    await page.getByText('Question 2 of 8', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Submit test' }).first().click();
    await page.getByText('Submit this attempt?').waitFor();
    await page.getByRole('button', { name: 'Submit final attempt' }).click();
    await page.getByText('Result and review').waitFor();
    pass('offline-capable PWA submitted and rendered a result');

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByText('Result and review').waitFor();
    pass('result survives a full reload');

    if (pageErrors.length) {
      throw new Error(`Page errors: ${pageErrors.join(' | ')}`);
    }
    console.log('\nPWA smoke checks passed.');
  } finally {
    await context.close();
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
