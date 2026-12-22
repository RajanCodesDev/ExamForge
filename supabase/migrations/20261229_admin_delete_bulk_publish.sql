-- Admin user deletion and bulk catalog publishing.

create or replace function public.app_admin_delete_profile(
  p_actor_id text,
  p_profile_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_target public.profiles%rowtype;
  v_old_username text;
  v_now text := now()::text;
begin
  if not public.app_admin_actor_is_admin(p_actor_id) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  if p_profile_id = p_actor_id then
    raise exception 'You cannot delete your own account';
  end if;

  select * into v_target
  from public.profiles
  where id = p_profile_id
  for update;

  if not found or v_target.is_deleted then
    raise exception 'Profile not found';
  end if;

  if v_target.is_primary_admin then
    raise exception 'The primary admin cannot be deleted';
  end if;

  v_old_username := v_target.username;

  update public.profiles
  set username = 'deleted-' || id,
      email = 'deleted-' || id || '@local.examforge',
      is_passwordless = false,
      is_deleted = true,
      is_primary_admin = false,
      updated_at = v_now
  where id = p_profile_id;

  update public.profile_credentials
  set password_hash = '!deleted', pin_hash = null, updated_at = v_now
  where user_id = p_profile_id;

  insert into public.admin_audit_log
    (actor_profile_id, target_profile_id, action, old_role, metadata)
  values
    (p_actor_id, p_profile_id, 'delete_profile', v_target.role, jsonb_build_object(
      'username', v_old_username
    ));

  return jsonb_build_object('deleted', true, 'profileId', p_profile_id);
end;
$$;

create or replace function public.app_admin_publish_catalog_entries(
  p_actor_id text,
  p_test_ids jsonb,
  p_exam_section_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_test_id text;
  v_test public.tests%rowtype;
  v_version public.test_versions%rowtype;
  v_section public.exam_sections%rowtype;
  v_entry public.catalog_entries%rowtype;
  v_count integer := 0;
begin
  if not public.app_admin_actor_is_admin(p_actor_id) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  select * into v_section from public.exam_sections where id = p_exam_section_id;
  if not found then
    raise exception 'Exam library not found';
  end if;

  if p_test_ids is null or jsonb_typeof(p_test_ids) <> 'array' or jsonb_array_length(p_test_ids) = 0 then
    raise exception 'Select at least one test to publish';
  end if;

  for v_test_id in select jsonb_array_elements_text(p_test_ids)
  loop
    select * into v_test from public.tests where id = v_test_id;
    if not found then
      raise exception 'Test not found: %', v_test_id;
    end if;

    select * into v_version
    from public.test_versions
    where test_id = v_test_id
    order by version desc
    limit 1;
    if not found then
      raise exception 'Test has no version: %', v_test_id;
    end if;

    update public.catalog_entries
    set status = 'archived', updated_at = now()
    where test_id = v_test_id
      and exam_section_id = p_exam_section_id
      and status = 'published'
      and test_version_id <> v_version.id;

    insert into public.catalog_entries
      (test_id, test_version_id, exam_section_id, status, published_by, published_at, updated_at)
    values
      (v_test_id, v_version.id, p_exam_section_id, 'published', p_actor_id, now(), now())
    on conflict (test_id, test_version_id, exam_section_id)
    do update set
      status = 'published',
      published_by = p_actor_id,
      published_at = now(),
      updated_at = now()
    returning * into v_entry;

    insert into public.admin_audit_log
      (actor_profile_id, action, metadata)
    values
      (p_actor_id, 'publish_catalog_entry', jsonb_build_object(
        'entryId', v_entry.id,
        'testId', v_test_id,
        'testVersionId', v_version.id,
        'examSectionId', p_exam_section_id,
        'bulk', true
      ));

    v_count := v_count + 1;
  end loop;

  return jsonb_build_object(
    'published', v_count,
    'examSectionId', p_exam_section_id
  );
end;
$$;

grant execute on function public.app_admin_delete_profile(text, text) to anon, authenticated;
grant execute on function public.app_admin_publish_catalog_entries(text, jsonb, text) to anon, authenticated;
