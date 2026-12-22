import { expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { TestDefinition } from '../../src/domain/test/schema';

export interface TestAccount {
  username: string;
  email: string;
  password: string;
}

export const DEFAULT_PASSWORD = 'ExamPass123!';

export function account(username: string): TestAccount {
  return {
    username,
    email: `${username}@example.test`,
    password: DEFAULT_PASSWORD,
  };
}

const samplePath = path.resolve(
  process.cwd(),
  'public/samples/sample-general-knowledge.json',
);

/**
 * Reads the shipped sample so the E2E fixture stays a real, valid paper. Overrides are
 * applied after parsing; a fresh clone is returned for every test.
 */
export function makeDefinition(
  overrides: Partial<TestDefinition> = {},
  questionCount?: number,
): TestDefinition {
  const base = JSON.parse(readFileSync(samplePath, 'utf8')) as TestDefinition;
  const definition = structuredClone(base);

  if (questionCount) {
    const template = definition.sections[0]?.questions[0];
    if (!template || template.type !== 'single_choice') {
      throw new Error('The sample needs a single-choice template to build a large test');
    }
    definition.sections = [
      {
        id: 'section-large',
        title: 'Large paper',
        description: 'Generated for performance testing.',
        questions: Array.from({ length: questionCount }, (_, index) => ({
          ...structuredClone(template),
          id: `perf-q-${index + 1}`,
          prompt: `Question ${index + 1}: which option is correct?`,
          tags: ['performance'],
        })),
      },
    ];
    definition.passingMarks = 0;
    definition.totalMarks = questionCount * template.marks;
  }

  return { ...definition, ...overrides };
}

/**
 * Completes the one-time paper onboarding screen shown to new profiles and legacy
 * profiles whose target paper was not yet set.
 */
export async function completeOnboarding(
  page: Page,
  paper: 'ASRB Prelims' | 'ASRB Mains' = 'ASRB Prelims',
): Promise<void> {
  await expect(
    page.getByRole('heading', { name: 'Which paper are you preparing for?' }),
  ).toBeVisible({ timeout: 20_000 });
  await page.getByRole('radio', { name: new RegExp(`^${paper}`) }).check();
  await page.getByRole('button', { name: 'Continue' }).click();
}

export async function register(
  page: Page,
  user: TestAccount,
  paper: 'ASRB Prelims' | 'ASRB Mains' = 'ASRB Prelims',
): Promise<void> {
  await page.goto('/#/register');
  await expect(page.getByRole('heading', { name: 'Create password account' })).toBeVisible();
  await page.getByLabel('Username', { exact: true }).fill(user.username);
  await page.getByLabel('Email', { exact: true }).fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByLabel('Confirm password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await completeOnboarding(page, paper);
  await expect(
    page.getByRole('heading', { name: `Welcome back, ${user.username}` }),
  ).toBeVisible({ timeout: 20_000 });
}

export async function signIn(
  page: Page,
  identifier: string,
  password: string,
  paper: 'ASRB Prelims' | 'ASRB Mains' = 'ASRB Prelims',
): Promise<void> {
  await page.goto('/#/login');
  const passwordButton = page.getByRole('button', { name: 'Sign in with a password account' });
  await passwordButton.waitFor({ state: 'visible', timeout: 10_000 }).catch(() => undefined);
  if (await passwordButton.isVisible()) {
    await passwordButton.click();
  }
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await page.getByLabel('Username or email').fill(identifier);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  const onboarding = page.getByRole('heading', { name: 'Which paper are you preparing for?' });
  const dashboard = page.getByRole('heading', { name: /Welcome back, / });
  await expect(onboarding.or(dashboard)).toBeVisible({ timeout: 20_000 });
  if (await onboarding.isVisible()) {
    await completeOnboarding(page, paper);
  }
  await expect(dashboard).toBeVisible({ timeout: 20_000 });
}

export async function attemptSignIn(
  page: Page,
  identifier: string,
  password: string,
): Promise<void> {
  await page.goto('/#/login');
  const passwordButton = page.getByRole('button', { name: 'Sign in with a password account' });
  await passwordButton.waitFor({ state: 'visible', timeout: 10_000 }).catch(() => undefined);
  if (await passwordButton.isVisible()) {
    await passwordButton.click();
  }
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await page.getByLabel('Username or email').fill(identifier);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

export async function signOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back', exact: true })).toBeVisible();
}

export async function importDefinition(
  page: Page,
  definition: TestDefinition,
): Promise<void> {
  await page.goto('/#/import');
  await expect(page.getByRole('heading', { name: 'Import a test' })).toBeVisible();
  await page.getByLabel('Or paste JSON').fill(JSON.stringify(definition));
  await page.getByRole('button', { name: 'Validate and preview' }).click();
  await expect(page.getByText(definition.title).first()).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Import test', exact: true }).click();
  await expect(page.getByText('Import complete')).toBeVisible({ timeout: 20_000 });
}

export async function openTest(page: Page, title: string): Promise<void> {
  // The sidebar "Test library" link has data-discover="true"; the main content
  // link does not, so we target the sidebar version using exact name match.
  await page.getByRole('link', { name: 'Test library', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Test library' })).toBeVisible();
  // Each imported test renders once in the profile's library.
  await page.getByRole('link', { name: title, exact: true }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
}

export async function startTest(page: Page, title: string): Promise<void> {
  await openTest(page, title);
  await page.getByRole('button', { name: 'Start test' }).click();
  await expect(page.getByText(/^Question 1 of \d+$/)).toBeVisible({ timeout: 20_000 });
}

export async function saveAndNext(page: Page): Promise<void> {
  await expect(page.getByText('All changes stored')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Save & Next' }).click();
}

export async function waitForSaved(page: Page): Promise<void> {
  await expect(page.getByText('All changes stored')).toBeVisible({ timeout: 15_000 });
}

/**
 * Sonner toasts sit over top-right actions and pause their dismiss timer while hovered,
 * so tests move the pointer away and wait for the notification stack to clear.
 */
export async function dismissToasts(page: Page): Promise<void> {
  await page.mouse.move(4, 4);
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 15_000 });
}

export async function submitAttempt(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Submit test' }).first().click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await page.getByRole('button', { name: 'Submit final attempt' }).click();
  await expect(page.getByRole('heading', { name: 'Result and review' })).toBeVisible({
    timeout: 20_000,
  });
}

export async function nav(page: Page, label: string): Promise<void> {
  await page.getByRole('link', { name: label, exact: true }).click();
}

/** Answers the shipped eight-question sample with every correct response. */
export async function answerSampleCorrectly(page: Page): Promise<void> {
  const radios = () => page.getByRole('radiogroup', { name: 'Answer options' });
  const checkboxes = () => page.getByRole('checkbox');

  // Q1 single choice: Mars (option index 1).
  await radios().getByRole('radio').nth(1).check();
  await saveAndNext(page);

  // Q2 multiple choice: Nehru and Indira Gandhi (indexes 0 and 2).
  await checkboxes().nth(0).check();
  await checkboxes().nth(2).check();
  await saveAndNext(page);

  // Q3 true/false: True.
  await radios().getByRole('radio').nth(0).check();
  await saveAndNext(page);

  // Q4 assertion/reason: first option.
  await radios().getByRole('radio').nth(0).check();
  await saveAndNext(page);

  // Q5 matching: each country to its capital.
  await page.getByRole('combobox', { name: 'Match for india' }).selectOption('new-delhi');
  await page.getByRole('combobox', { name: 'Match for japan' }).selectOption('tokyo');
  await page.getByRole('combobox', { name: 'Match for france' }).selectOption('paris');
  await page.getByRole('combobox', { name: 'Match for australia' }).selectOption('canberra');
  await saveAndNext(page);

  // Q6 ordering: the sample starts in the correct order; exercise both move buttons.
  await page.getByRole('button', { name: 'Move evaporation down' }).click();
  await page.getByRole('button', { name: 'Move evaporation up' }).click();
  await saveAndNext(page);

  // Q7 Hindi single choice: index 1.
  await radios().getByRole('radio').nth(1).check();
  await saveAndNext(page);

  // Q8 multiple choice: area, circumference, diameter (indexes 0, 1, 2).
  await checkboxes().nth(0).check();
  await checkboxes().nth(1).check();
  await checkboxes().nth(2).check();
  await waitForSaved(page);
}
