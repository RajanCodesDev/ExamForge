import { expect, test, type Page } from '@playwright/test';
import {
  account,
  dismissToasts,
  importDefinition,
  makeDefinition,
  register,
} from './support';

async function openLibrary(page: Page): Promise<void> {
  await page.getByRole('link', { name: 'Test library', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Test library' })).toBeVisible();
}

function libraryCards(page: Page) {
  return page.getByTestId('library-test-card');
}

test('imports all new tests from a searched profile, skips existing ones, and keeps exam labels', async ({
  page,
}) => {
  const sourceUser = 'e2e.shared.source';
  const sharedGeneral = makeDefinition({
    id: 'e2e-shared-general',
    title: 'Shared General Paper',
    version: 1,
  });
  const sharedTechnical = makeDefinition({
    id: 'e2e-shared-technical',
    title: 'Shared Technical Paper',
    version: 1,
    subject: 'Physics',
    category: 'Technical',
  });
  const sharedTests = [
    {
      id: sharedGeneral.id,
      ownerUsername: sourceUser,
      title: sharedGeneral.title,
      description: sharedGeneral.description,
      subject: sharedGeneral.subject,
      category: sharedGeneral.category,
      difficulty: sharedGeneral.difficulty,
      exam: 'ASRB Prelims',
      durationSeconds: sharedGeneral.durationSeconds,
      questionCount: sharedGeneral.sections.reduce((sum, section) => sum + section.questions.length, 0),
      totalMarks: sharedGeneral.totalMarks,
      version: sharedGeneral.version,
      tags: sharedGeneral.tags ?? [],
      createdAt: new Date().toISOString(),
      definition: sharedGeneral,
    },
    {
      id: sharedTechnical.id,
      ownerUsername: sourceUser,
      title: sharedTechnical.title,
      description: sharedTechnical.description,
      subject: sharedTechnical.subject,
      category: sharedTechnical.category,
      difficulty: sharedTechnical.difficulty,
      exam: 'NET English',
      durationSeconds: sharedTechnical.durationSeconds,
      questionCount: sharedTechnical.sections.reduce((sum, section) => sum + section.questions.length, 0),
      totalMarks: sharedTechnical.totalMarks,
      version: sharedTechnical.version,
      tags: sharedTechnical.tags ?? [],
      createdAt: new Date().toISOString(),
      definition: sharedTechnical,
    },
  ];

  await page.route(/\/rest\/v1\/rpc\/app_shared_test_search/, async (route) => {
    const body = route.request().postDataJSON() as { p_username?: string };
    const found = (body.p_username ?? '').trim().toLowerCase() === sourceUser;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        found
          ? {
              ownerUsername: sourceUser,
              tests: sharedTests.map(({ definition: _definition, ...summary }) => summary),
            }
          : null,
      ),
    });
  });
  await page.route(/\/rest\/v1\/rpc\/app_shared_tests_collection/, async (route) => {
    const body = route.request().postDataJSON() as { p_username?: string };
    const found = (body.p_username ?? '').trim().toLowerCase() === sourceUser;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(found ? { ownerUsername: sourceUser, tests: sharedTests } : null),
    });
  });

  const importer = account('e2e.library.importall');
  await register(page, importer);

  // The importer already owns one of the shared tests; import-all must skip it.
  await importDefinition(page, sharedGeneral);
  await openLibrary(page);
  await expect(page.getByText('Global Library')).toHaveCount(0);

  await page.getByLabel('Username to search').fill(sourceUser);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByText('Already in library')).toHaveCount(1);

  await page.getByRole('button', { name: 'Import all tests' }).click();
  await expect(
    page.getByText('Imported 1 test; skipped 1 already in your library.'),
  ).toBeVisible();

  await expect(libraryCards(page)).toHaveCount(2);
  const importedCard = libraryCards(page).filter({ hasText: sharedTechnical.title });
  await expect(importedCard).toContainText('NET English');
  await expect(libraryCards(page).filter({ hasText: sharedGeneral.title })).toHaveCount(1);

  await dismissToasts(page);
  await expect(page.getByText('Already in library')).toHaveCount(2);
  await page.getByRole('button', { name: 'Import all tests' }).click();
  await expect(page.getByText('All 2 shared tests are already in your library.')).toBeVisible();
  await expect(libraryCards(page)).toHaveCount(2);

  await page.getByLabel('Filter by exam').selectOption('NET English');
  await expect(libraryCards(page)).toHaveCount(1);
  await expect(libraryCards(page).first()).toContainText(sharedTechnical.title);
});

test('assigns exams, filters, deletes from a card menu, and bulk deletes via long press', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const first = makeDefinition({
    id: 'e2e-library-first',
    title: 'Library Exam Paper One',
  });
  const second = makeDefinition({
    id: 'e2e-library-second',
    title: 'Library Exam Paper Two',
  });
  const third = makeDefinition({
    id: 'e2e-library-third',
    title: 'Library Exam Paper Three',
  });

  await register(page, account('e2e.library.features'));
  await importDefinition(page, first);
  await importDefinition(page, second);
  await importDefinition(page, third);
  await openLibrary(page);

  await expect(page.getByText('Global Library')).toHaveCount(0);
  await expect(libraryCards(page)).toHaveCount(3);
  await dismissToasts(page);

  // Assign an exam from the card action menu and filter by exam section.
  await page
    .getByRole('button', { name: `Actions for ${first.title}`, exact: true })
    .click();
  await page.getByRole('menuitemradio', { name: 'ASRB Prelims', exact: true }).click();
  await expect(page.getByText(`Moved "${first.title}" to ASRB Prelims.`)).toBeVisible();
  await expect(
    libraryCards(page).filter({ hasText: first.title }),
  ).toContainText('ASRB Prelims');

  await dismissToasts(page);
  await page.getByLabel('Filter by exam').selectOption('ASRB Prelims');
  await expect(libraryCards(page)).toHaveCount(1);
  await expect(libraryCards(page).first()).toContainText(first.title);
  await page.getByLabel('Filter by exam').selectOption('all');
  await expect(libraryCards(page)).toHaveCount(3);

  // Delete a single test directly from its card menu.
  await page.getByRole('button', { name: `Actions for ${third.title}`, exact: true }).click();
  await page.getByRole('menuitem', { name: 'Delete test', exact: true }).click();
  const singleDialog = page.getByRole('alertdialog');
  await expect(singleDialog).toBeVisible();
  await singleDialog.getByRole('button', { name: 'Delete test', exact: true }).click();
  await expect(page.getByText(`Deleted "${third.title}" from your library.`)).toBeVisible();
  await expect(libraryCards(page)).toHaveCount(2);
  await dismissToasts(page);

  // Long-press a card to enter selection mode, then click another card and bulk delete.
  const heading = page.getByRole('heading', { name: first.title });
  const box = await heading.boundingBox();
  if (!box) throw new Error('The first test card heading is not visible');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(750);
  await page.mouse.up();
  await expect(page.getByText('1 selected')).toBeVisible();
  await expect(page).toHaveURL(/#\/tests$/);

  await page.getByRole('heading', { name: second.title }).click();
  await expect(page.getByText('2 selected')).toBeVisible();
  await page.getByRole('button', { name: 'Delete selected', exact: true }).click();
  const bulkDialog = page.getByRole('alertdialog');
  await expect(bulkDialog).toContainText('Delete 2 selected tests?');
  await bulkDialog.getByRole('button', { name: 'Delete selected', exact: true }).click();
  await expect(page.getByText('Deleted 2 tests from your library.')).toBeVisible();
  await expect(libraryCards(page)).toHaveCount(0);
  await expect(page.getByText('No tests in your library yet')).toBeVisible();
});
