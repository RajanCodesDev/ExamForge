import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  account,
  nav,
  register,
  submitAttempt,
} from './support';

interface DailyQuizSample {
  date: string;
  paper: 'ASRB Prelims' | 'ASRB Mains';
  title?: string;
  [key: string]: unknown;
}

interface MockQuizRow {
  quiz_date: string;
  paper: 'ASRB Prelims' | 'ASRB Mains';
  payload: DailyQuizSample;
  revision: number;
  uploaded_at: string;
  published: boolean;
}

function localDateString(date: Date = new Date()): string {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function samplePayload(
  paper: 'ASRB Prelims' | 'ASRB Mains',
  date: string,
): DailyQuizSample {
  const file = path.resolve(process.cwd(), 'public/samples/sample-daily-quiz.json');
  const payload = JSON.parse(readFileSync(file, 'utf8')) as DailyQuizSample;
  return {
    ...payload,
    date,
    paper,
    title: `${paper} Daily Quiz - ${date}`,
  };
}

function quizRow(payload: DailyQuizSample, revision = 1): MockQuizRow {
  return {
    quiz_date: payload.date,
    paper: payload.paper,
    payload,
    revision,
    uploaded_at: new Date().toISOString(),
    published: true,
  };
}

async function mockCloud(page: Page, rows: MockQuizRow[]): Promise<void> {
  await page.route(/\/rest\/v1\/profile_backups/, async (route) => {
    if (route.request().method() === 'POST') {
      await route.fulfill({ status: 201, contentType: 'application/json', body: '' });
      return;
    }
    if (route.request().method() === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: '[]',
      });
      return;
    }
    await route.fulfill({ status: 204, body: '' });
  });

  await page.route(/\/rest\/v1\/daily_quizzes/, async (route) => {
    const request = route.request();
    if (request.method() !== 'GET') {
      await route.fulfill({ status: 204, body: '' });
      return;
    }
    const url = new URL(request.url());
    const date = (url.searchParams.get('quiz_date') ?? '').replace(/^eq\./i, '');
    const paper = (url.searchParams.get('paper') ?? '').replace(/^eq\./i, '');
    const published = (url.searchParams.get('published') ?? '').replace(/^eq\./i, '');
    const matches = rows.filter(
      (row) =>
        (!date || row.quiz_date === date) &&
        (!paper || row.paper === paper) &&
        (!published || String(row.published) === published),
    );
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(matches),
    });
  });
}

test('asks for the target paper during onboarding and lets Settings change it', async ({
  page,
}) => {
  const today = localDateString();
  await mockCloud(page, [quizRow(samplePayload('ASRB Prelims', today))]);
  const user = account('e2e.onboarding.settings');

  await page.goto('/#/register');
  await expect(page.getByRole('heading', { name: 'Create password account' })).toBeVisible();
  await page.getByLabel('Username', { exact: true }).fill(user.username);
  await page.getByLabel('Email', { exact: true }).fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByLabel('Confirm password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(
    page.getByRole('heading', { name: 'Which paper are you preparing for?' }),
  ).toBeVisible({ timeout: 20_000 });
  await expect(page).toHaveURL(/#\/onboarding$/);
  await expect(
    page.getByRole('heading', { name: `Welcome back, ${user.username}` }),
  ).toHaveCount(0);
  await expect(page.getByText('You can change this paper anytime in Settings.')).toBeVisible();
  await expect(page.getByRole('radio', { name: /^ASRB Prelims/ })).toBeVisible();
  await expect(page.getByRole('radio', { name: /^ASRB Mains/ })).toBeVisible();

  await page.getByRole('radio', { name: /^ASRB Mains/ }).check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(
    page.getByRole('heading', { name: `Welcome back, ${user.username}` }),
  ).toBeVisible({ timeout: 20_000 });

  await nav(page, 'Settings');
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await expect(page.getByRole('radio', { name: /^ASRB Mains/ })).toBeChecked();

  await page.getByRole('radio', { name: /^ASRB Prelims/ }).check();
  await page.getByRole('button', { name: 'Save paper' }).click();
  await expect(page.getByText('Target paper saved as ASRB Prelims.')).toBeVisible();
  await expect(page.getByRole('radio', { name: /^ASRB Prelims/ })).toBeChecked();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await expect(page.getByRole('radio', { name: /^ASRB Prelims/ })).toBeChecked();
});

test('shows today’s cloud Daily Quiz, starts, resumes, submits, and keeps it out of the library', async ({
  page,
}) => {
  const today = localDateString();
  const payload = samplePayload('ASRB Prelims', today);
  await mockCloud(page, [quizRow(payload)]);
  const user = account('e2e.daily.journey');
  await register(page, user, 'ASRB Prelims');

  await nav(page, 'Daily Quiz');
  await expect(page.getByRole('heading', { name: 'Daily Quiz' })).toBeVisible();
  await expect(page.getByText(payload.title ?? '')).toBeVisible();
  await expect(page.getByText('15 GK + 15 English')).toBeVisible();
  await expect(page.getByText(/\+1 correct · −0\.25 wrong/)).toBeVisible();
  await expect(page.getByText("Today's paper")).toBeVisible();
  await expect(page.getByRole('heading', { name: 'General Knowledge' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'English' })).toBeVisible();
  await expect(page.getByText('15 questions').first()).toBeVisible();

  await page.getByRole('button', { name: 'Start quiz' }).click();
  await expect(page.getByText('Question 1 of 30', { exact: true })).toBeVisible({
    timeout: 20_000,
  });

  await page.goto('/#/daily-quiz');
  await expect(page.getByRole('link', { name: 'Resume quiz' })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText(/An attempt is in progress/)).toBeVisible();
  await page.getByRole('link', { name: 'Resume quiz' }).click();
  await expect(page.getByText('Question 1 of 30', { exact: true })).toBeVisible({
    timeout: 20_000,
  });

  await submitAttempt(page);
  await page.goto('/#/daily-quiz');
  await expect(page.getByText('Latest attempt completed')).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByRole('link', { name: 'Review result' })).toBeVisible();

  await nav(page, 'Test library');
  await expect(page.getByRole('heading', { name: 'Test library' })).toBeVisible();
  await expect(page.getByText('No tests in your library yet')).toBeVisible();
  await expect(page.getByText(payload.title ?? '')).toHaveCount(0);
});

test('shows a not-published state and reloads the quiz after changing paper in Settings', async ({
  page,
}) => {
  const today = localDateString();
  const mainsPayload = samplePayload('ASRB Mains', today);
  await mockCloud(page, [quizRow(mainsPayload)]);
  const user = account('e2e.daily.paper');
  await register(page, user, 'ASRB Prelims');

  await nav(page, 'Daily Quiz');
  await expect(
    page.getByRole('heading', { name: "Today's Daily Quiz is not ready yet" }),
  ).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/Selected paper: ASRB Prelims/)).toBeVisible();
  await expect(page.getByText(/has not been published yet/)).toBeVisible();

  await page.getByRole('link', { name: 'Change paper in Settings' }).click();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await page.getByRole('radio', { name: /^ASRB Mains/ }).check();
  await page.getByRole('button', { name: 'Save paper' }).click();
  await expect(page.getByText('Target paper saved as ASRB Mains.')).toBeVisible();

  await nav(page, 'Daily Quiz');
  await expect(page.getByText(mainsPayload.title ?? '')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('ASRB Mains').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start quiz' })).toBeVisible();
});

test('sends newly created quick profiles through paper onboarding before the dashboard', async ({
  page,
}) => {
  await mockCloud(page, []);
  const username = 'e2e.daily.quick';

  await page.goto('/#/login');
  await expect(page.getByRole('heading', { name: 'Choose a profile' })).toBeVisible();
  await page.getByRole('button', { name: 'Create a profile' }).click();
  await expect(page.getByRole('heading', { name: 'Create a profile' })).toBeVisible();
  await page.getByLabel('Profile name').fill(username);
  await page.getByRole('button', { name: 'Create profile' }).click();

  await expect(
    page.getByRole('heading', { name: 'Which paper are you preparing for?' }),
  ).toBeVisible({ timeout: 20_000 });
  await expect(page).toHaveURL(/#\/onboarding$/);
  await page.getByRole('radio', { name: /^ASRB Prelims/ }).check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: `Welcome back, ${username}` })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByRole('link', { name: 'Daily Quiz', exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: `Welcome back, ${username}` })).toBeVisible();
});
