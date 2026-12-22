import { describe, expect, it } from 'vitest';
import { createAppServices } from '@/services';
import { createMemoryDriver } from '../helpers/pglite';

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
