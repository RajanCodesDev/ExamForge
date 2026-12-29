import { describe, expect, it } from 'vitest';
import { createAppServices } from '@/services';
import { createMemoryDriver } from '../helpers/pglite';
import { readSampleText } from '../helpers/samples';

async function setup() {
  const driver = await createMemoryDriver();
  const services = await createAppServices(driver);
  const alice = await services.auth.createProfile({ username: 'alice', pin: '' });
  const bob = await services.auth.createProfile({ username: 'bob', pin: '' });
  const carol = await services.auth.createProfile({ username: 'carol', pin: '' });
  await driver.query(
    `update public.profiles
        set role = 'admin', is_primary_admin = true
      where id = $1`,
    [alice.id],
  );
  return { driver, services, alice, bob, carol };
}

describe('admin accounts', () => {
  it('lists profiles and allows admins to promote and demote other admins', async () => {
    const { driver, services, alice, bob, carol } = await setup();

    const initial = await services.admin.listProfiles(alice.id);
    expect(initial.total).toBe(3);
    expect(initial.items.find((profile) => profile.id === alice.id)).toMatchObject({
      role: 'admin',
      isPrimaryAdmin: true,
    });

    await expect(services.admin.listProfiles(bob.id)).rejects.toThrow(/admin access required/i);
    await expect(services.admin.setRole(bob.id, carol.id, 'admin')).rejects.toThrow(
      /admin access required/i,
    );

    const promoted = await services.admin.promoteToAdmin(alice.id, bob.id);
    expect(promoted).toMatchObject({ id: bob.id, role: 'admin', isPrimaryAdmin: false });

    // A promoted admin can list profiles and manage other admins.
    expect((await services.admin.listProfiles(bob.id)).total).toBe(3);
    await expect(services.admin.setRole(bob.id, bob.id, 'student')).rejects.toThrow(
      /cannot change your own role/i,
    );
    await expect(services.admin.demoteToStudent(bob.id, alice.id)).rejects.toThrow(
      /primary admin cannot be demoted/i,
    );

    await services.admin.promoteToAdmin(alice.id, carol.id);
    const demoted = await services.admin.demoteToStudent(bob.id, carol.id);
    expect(demoted.role).toBe('student');

    const demotedBob = await services.admin.demoteToStudent(alice.id, bob.id);
    expect(demotedBob.role).toBe('student');
    await expect(services.admin.listProfiles(bob.id)).rejects.toThrow(/admin access required/i);

    const audit = await driver.query<{ count: number }>(
      'select count(*)::int as count from public.admin_audit_log',
    );
    expect(audit.rows[0]?.count).toBe(4);

    await expect(services.auth.deleteProfile(alice.id)).rejects.toThrow(/primary admin cannot be deleted/i);

    await driver.close();
  });

  it('creates exam libraries and publishes or unpublishes tests', async () => {
    const { driver, services, alice, bob } = await setup();
    const general = await services.testLibrary.import(readSampleText('general'), alice.id);

    await expect(
      services.admin.createExamSection(bob.id, { title: 'SSC CGL' }),
    ).rejects.toThrow(/admin access required/i);

    const section = await services.admin.createExamSection(alice.id, { title: 'SSC CGL' });
    expect(section).toMatchObject({ id: 'ssc_cgl', title: 'SSC CGL' });
    await expect(
      services.admin.createExamSection(alice.id, { title: 'SSC CGL' }),
    ).rejects.toThrow(/already exists/i);
    const sections = await services.testLibrary.examSections();
    expect(sections.find((item) => item.id === 'ssc_cgl')).toMatchObject({
      title: 'SSC CGL',
    });
    const targetPaper = await services.auth.setTargetPaper(bob.id, section.title);
    expect(targetPaper.targetPaper).toBe('SSC CGL');
    expect((await services.auth.getUser(bob.id))?.targetPaper).toBe('SSC CGL');

    const tests = await services.admin.listTests(alice.id);
    expect(tests.items.some((test) => test.id === general.testId)).toBe(true);

    await services.admin.publishCatalogEntry(alice.id, {
      testId: general.testId,
      examSectionId: section.id,
    });

    const published = await services.testLibrary.listExamLibrary(section.id);
    expect(published).toHaveLength(1);
    expect(published[0]).toMatchObject({
      examSectionId: 'ssc_cgl',
      examSectionTitle: 'SSC CGL',
    });

    const adminEntries = await services.admin.listCatalogEntries(alice.id);
    expect(adminEntries).toHaveLength(1);
    expect(adminEntries[0]?.status).toBe('published');

    await services.admin.unpublishCatalogEntry(alice.id, adminEntries[0]!.entryId);
    expect(await services.testLibrary.listExamLibrary(section.id)).toEqual([]);
    const afterUnpublish = await services.admin.listCatalogEntries(alice.id);
    expect(afterUnpublish[0]?.status).toBe('archived');

    const audit = await driver.query<{ count: number }>(
      `select count(*)::int as count from public.admin_audit_log
        where action in ('create_exam_section', 'publish_catalog_entry', 'unpublish_catalog_entry')`,
    );
    expect(audit.rows[0]?.count).toBe(3);

    await driver.close();
  });

  it('deletes non-primary users and bulk publishes tests into one exam library', async () => {
    const { driver, services, alice, bob } = await setup();
    const general = await services.testLibrary.import(readSampleText('general'), alice.id);
    const technical = await services.testLibrary.import(readSampleText('technical'), alice.id);
    const section = await services.admin.createExamSection(alice.id, { title: 'SSC CGL' });

    await services.admin.publishCatalogEntries(alice.id, {
      testIds: [general.testId, technical.testId],
      examSectionId: section.id,
    });
    const published = await services.testLibrary.listExamLibrary(section.id);
    expect(published).toHaveLength(2);

    await expect(services.admin.deleteProfile(bob.id, bob.id)).rejects.toThrow(
      /admin access required/i,
    );
    await expect(services.admin.deleteProfile(alice.id, alice.id)).rejects.toThrow(
      /cannot delete your own account/i,
    );
    await expect(services.admin.deleteProfile(alice.id, bob.id)).resolves.toBeUndefined();
    expect(await services.auth.getUser(bob.id)).toBeNull();
    expect((await services.admin.listProfiles(alice.id)).total).toBe(2);

    const audit = await driver.query<{ count: number }>(
      `select count(*)::int as count from public.admin_audit_log where action = 'delete_profile'`,
    );
    expect(audit.rows[0]?.count).toBe(1);

    await driver.close();
  });

  it('deletes an exam library and cleans catalog entries, test labels, and target papers', async () => {
    const { driver, services, alice, bob } = await setup();
    const general = await services.testLibrary.import(readSampleText('general'), alice.id);
    await services.testLibrary.setExam(alice.id, general.testId, 'NET English');
    await services.admin.publishCatalogEntry(alice.id, {
      testId: general.testId,
      examSectionId: 'NET English',
    });
    await services.auth.setTargetPaper(bob.id, 'NET English');
    expect(await services.testLibrary.listExamLibrary('NET English')).toHaveLength(1);

    await expect(services.admin.deleteExamSection(bob.id, 'NET English')).rejects.toThrow(
      /admin access required/i,
    );

    const removed = await services.admin.deleteExamSection(alice.id, 'NET English');
    expect(removed).toMatchObject({
      deleted: true,
      examSectionId: 'NET English',
      title: 'NET English',
      removedCatalogEntries: 1,
      clearedTargets: 1,
      clearedTests: 1,
    });

    const sections = await services.testLibrary.examSections();
    expect(sections.map((section) => section.id)).toEqual(['ASRB Prelims', 'ASRB Mains']);
    expect(await services.testLibrary.listExamLibrary('NET English')).toEqual([]);
    expect((await services.testLibrary.detail(alice.id, general.testId))?.exam).toBeNull();
    expect((await services.auth.getUser(bob.id))?.targetPaper).toBeNull();
    await expect(services.admin.deleteExamSection(alice.id, 'NET English')).rejects.toThrow(
      /not found/i,
    );

    const audit = await driver.query<{ count: number }>(
      `select count(*)::int as count from public.admin_audit_log
        where action = 'delete_exam_section'`,
    );
    expect(audit.rows[0]?.count).toBe(1);

    await driver.close();
  });

  it('makes the first promoted admin primary when none exists', async () => {
    const driver = await createMemoryDriver();
    const services = await createAppServices(driver);
    const alice = await services.auth.createProfile({ username: 'alice', pin: '' });
    const bob = await services.auth.createProfile({ username: 'bob', pin: '' });
    await driver.query(
      `update public.profiles set role = 'admin', is_primary_admin = true where id = $1`,
      [alice.id],
    );

    // Remove the primary flag to simulate a fresh deployment with no primary admin.
    await driver.query('update public.profiles set is_primary_admin = false');
    const promoted = await services.admin.promoteToAdmin(alice.id, bob.id);
    expect(promoted.isPrimaryAdmin).toBe(true);

    await driver.close();
  });
});
