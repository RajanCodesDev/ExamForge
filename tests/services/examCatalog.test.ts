import { describe, expect, it } from 'vitest';
import { createAppServices } from '@/services';
import { createMemoryDriver } from '../helpers/pglite';
import { readSampleText } from '../helpers/samples';

describe('curated exam library catalog', () => {
  it('publishes a test version globally without adding it to a user library', async () => {
    const driver = await createMemoryDriver();
    const services = await createAppServices(driver);
    const alice = await services.auth.createProfile({ username: 'alice', pin: '' });
    const bob = await services.auth.createProfile({ username: 'bob', pin: '' });

    const general = await services.testLibrary.import(readSampleText('general'), alice.id);
    const technical = await services.testLibrary.import(readSampleText('technical'), alice.id);
    const generalDetail = await services.testLibrary.detail(alice.id, general.testId);
    const technicalDetail = await services.testLibrary.detail(alice.id, technical.testId);
    const generalVersion = generalDetail?.versions[0];
    const technicalVersion = technicalDetail?.versions[0];
    expect(generalVersion).toBeTruthy();
    expect(technicalVersion).toBeTruthy();

    const published = await driver.query<{ id: string }>(
      `insert into public.catalog_entries
         (test_id, test_version_id, exam_section_id, status, published_by, published_at)
       values ($1, $2, 'ASRB Prelims', 'published', $3, now())
       returning id`,
      [general.testId, generalVersion!.id, alice.id],
    );
    const entryId = published.rows[0]?.id;
    expect(entryId).toBeTruthy();

    // Draft entries are not visible in the public catalog.
    await driver.query(
      `insert into public.catalog_entries
         (test_id, test_version_id, exam_section_id, status)
       values ($1, $2, 'ASRB Mains', 'draft')`,
      [technical.testId, technicalVersion!.id],
    );

    const sections = await services.testLibrary.examSections();
    expect(sections.map((section) => section.id)).toEqual([
      'ASRB Prelims',
      'ASRB Mains',
      'NET English',
    ]);

    const all = await services.testLibrary.listExamLibrary();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({
      entryId,
      testId: general.testId,
      exam: 'ASRB Prelims',
      title: 'General Knowledge Sampler',
      totalQuestions: 8,
    });
    expect(await services.testLibrary.listExamLibrary('ASRB Mains')).toEqual([]);

    const detail = await services.testLibrary.examLibraryEntry(entryId!);
    expect(detail?.definition.id).toBe('sample-general-knowledge');

    // Bob has not imported the test, but can start it directly from the exam library.
    expect(
      (await services.testLibrary.list(bob.id)).filter((test) => test.importedByCurrentUser),
    ).toEqual([]);
    const attempt = await services.exam.startOrResume(bob.id, general.testId);
    expect(attempt.resumed).toBe(false);
    const context = await services.exam.getAttempt(bob.id, attempt.attemptId);
    expect(context.test.id).toBe(general.testId);

    await driver.close();
  });
});
