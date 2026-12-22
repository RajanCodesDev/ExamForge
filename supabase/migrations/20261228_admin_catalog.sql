-- Admin Exam Library management: create exam sections, publish tests, and
-- unpublish catalog entries. Uses the existing profile-session bridge until
-- Supabase Auth hardening replaces p_actor_id with auth.uid().

create unique index if not exists idx_catalog_one_published_per_test_section
  on public.catalog_entries (test_id, exam_section_id)
  where status = 'published';

create or replace function public.app_catalog_list(p_exam_section_id text default null)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'entryId', c.id,
    'testId', t.id,
    'testVersionId', v.id,
    'sourceId', t.source_id,
    'exam', s.title,
    'examSectionId', s.id,
    'examSectionTitle', s.title,
    'title', t.title,
    'description', t.description,
    'subject', t.subject,
    'category', t.category,
    'difficulty', t.difficulty,
    'tags', t.tags_json,
    'version', v.version,
    'totalQuestions', v.question_count,
    'totalMarks', v.total_marks,
    'passingMarks', v.passing_marks,
    'durationSeconds', v.duration_seconds,
    'createdAt', t.created_at,
    'updatedAt', t.updated_at
  ) order by c.published_at desc nulls last, t.title asc), '[]'::jsonb)
  from public.catalog_entries c
  join public.tests t on t.id = c.test_id
  join public.test_versions v on v.id = c.test_version_id
  join public.exam_sections s on s.id = c.exam_section_id
  where c.status = 'published'
    and (p_exam_section_id is null or p_exam_section_id = '' or c.exam_section_id = p_exam_section_id);
$$;

create or replace function public.app_catalog_get(p_entry_id text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'entryId', c.id,
    'testId', t.id,
    'testVersionId', v.id,
    'sourceId', t.source_id,
    'exam', s.title,
    'examSectionId', s.id,
    'examSectionTitle', s.title,
    'title', t.title,
    'description', t.description,
    'subject', t.subject,
    'category', t.category,
    'difficulty', t.difficulty,
    'tags', t.tags_json,
    'version', v.version,
    'totalQuestions', v.question_count,
    'totalMarks', v.total_marks,
    'passingMarks', v.passing_marks,
    'durationSeconds', v.duration_seconds,
    'createdAt', t.created_at,
    'updatedAt', t.updated_at,
    'definition', v.definition_json
  )
  from public.catalog_entries c
  join public.tests t on t.id = c.test_id
  join public.test_versions v on v.id = c.test_version_id
  join public.exam_sections s on s.id = c.exam_section_id
  where c.id = p_entry_id
    and c.status = 'published';
$$;

create or replace function public.app_admin_create_exam_section(
  p_actor_id text,
  p_title text,
  p_id text default null,
  p_sort_order integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_title text := trim(coalesce(p_title, ''));
  v_id text;
  v_sort integer;
  v_section public.exam_sections%rowtype;
begin
  if not public.app_admin_actor_is_admin(p_actor_id) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;
  if length(v_title) < 2 then
    raise exception 'Exam library name must be at least 2 characters';
  end if;

  v_id := nullif(trim(coalesce(p_id, '')), '');
  if v_id is null then
    v_id := trim(both '_' from lower(regexp_replace(v_title, '[^A-Za-z0-9]+', '_', 'g')));
  end if;
  if v_id = '' then
    raise exception 'Exam library code is required';
  end if;
  if exists (select 1 from public.exam_sections where id = v_id) then
    raise exception 'An exam library with that code already exists';
  end if;

  if p_sort_order is null then
    select coalesce(max(sort_order), 0) + 1 into v_sort from public.exam_sections;
  else
    v_sort := p_sort_order;
  end if;

  insert into public.exam_sections (id, title, sort_order)
  values (v_id, v_title, v_sort)
  returning * into v_section;

  insert into public.admin_audit_log
    (actor_profile_id, action, metadata)
  values
    (p_actor_id, 'create_exam_section', jsonb_build_object(
      'examSectionId', v_section.id,
      'title', v_section.title
    ));

  return jsonb_build_object(
    'id', v_section.id,
    'title', v_section.title,
    'sortOrder', v_section.sort_order
  );
end;
$$;

create or replace function public.app_admin_list_tests(
  p_actor_id text,
  p_search text default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 50), 200));
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_search text := nullif(trim(coalesce(p_search, '')), '');
  v_total integer := 0;
  v_items jsonb := '[]'::jsonb;
begin
  if not public.app_admin_actor_is_admin(p_actor_id) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  select count(*)::integer
  into v_total
  from public.tests t
  where v_search is null
    or t.title ilike ('%' || v_search || '%')
    or t.source_id ilike ('%' || v_search || '%')
    or t.subject ilike ('%' || v_search || '%')
    or t.category ilike ('%' || v_search || '%');

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', x.id,
    'sourceId', x.source_id,
    'title', x.title,
    'description', x.description,
    'subject', x.subject,
    'category', x.category,
    'difficulty', x.difficulty,
    'exam', x.exam,
    'archivedAt', x.archived_at,
    'latestVersion', x.version,
    'latestVersionId', x.version_id,
    'totalQuestions', x.question_count,
    'totalMarks', x.total_marks,
    'durationSeconds', x.duration_seconds,
    'createdAt', x.created_at,
    'updatedAt', x.updated_at
  ) order by x.updated_at desc, x.title asc), '[]'::jsonb)
  into v_items
  from (
    select t.*, lv.version, lv.id as version_id, lv.question_count,
           lv.total_marks, lv.duration_seconds
    from public.tests t
    join public.test_versions lv
      on lv.test_id = t.id
     and lv.version = (select max(version) from public.test_versions where test_id = t.id)
    where v_search is null
      or t.title ilike ('%' || v_search || '%')
      or t.source_id ilike ('%' || v_search || '%')
      or t.subject ilike ('%' || v_search || '%')
      or t.category ilike ('%' || v_search || '%')
    order by t.updated_at desc, t.title asc
    limit v_limit
    offset v_offset
  ) x;

  return jsonb_build_object(
    'items', v_items,
    'total', v_total,
    'limit', v_limit,
    'offset', v_offset
  );
end;
$$;

create or replace function public.app_admin_publish_catalog_entry(
  p_actor_id text,
  p_test_id text,
  p_exam_section_id text,
  p_test_version_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_test public.tests%rowtype;
  v_version public.test_versions%rowtype;
  v_section public.exam_sections%rowtype;
  v_entry public.catalog_entries%rowtype;
begin
  if not public.app_admin_actor_is_admin(p_actor_id) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  select * into v_test from public.tests where id = p_test_id;
  if not found then
    raise exception 'Test not found';
  end if;

  if p_test_version_id is not null then
    select * into v_version from public.test_versions where id = p_test_version_id and test_id = p_test_id;
  else
    select * into v_version from public.test_versions
    where test_id = p_test_id
    order by version desc
    limit 1;
  end if;
  if not found then
    raise exception 'Test version not found';
  end if;

  select * into v_section from public.exam_sections where id = p_exam_section_id;
  if not found then
    raise exception 'Exam library not found';
  end if;

  update public.catalog_entries
  set status = 'archived', updated_at = now()
  where test_id = p_test_id
    and exam_section_id = p_exam_section_id
    and status = 'published'
    and test_version_id <> v_version.id;

  insert into public.catalog_entries
    (test_id, test_version_id, exam_section_id, status, published_by, published_at, updated_at)
  values
    (p_test_id, v_version.id, p_exam_section_id, 'published', p_actor_id, now(), now())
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
      'testId', p_test_id,
      'testVersionId', v_version.id,
      'examSectionId', p_exam_section_id
    ));

  return jsonb_build_object(
    'entryId', v_entry.id,
    'testId', v_entry.test_id,
    'testVersionId', v_entry.test_version_id,
    'examSectionId', v_entry.exam_section_id,
    'status', v_entry.status,
    'publishedAt', v_entry.published_at
  );
end;
$$;

create or replace function public.app_admin_unpublish_catalog_entry(
  p_actor_id text,
  p_entry_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_entry public.catalog_entries%rowtype;
begin
  if not public.app_admin_actor_is_admin(p_actor_id) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  update public.catalog_entries
  set status = 'archived', updated_at = now()
  where id = p_entry_id
  returning * into v_entry;

  if not found then
    raise exception 'Catalog entry not found';
  end if;

  insert into public.admin_audit_log
    (actor_profile_id, action, metadata)
  values
    (p_actor_id, 'unpublish_catalog_entry', jsonb_build_object(
      'entryId', v_entry.id,
      'testId', v_entry.test_id,
      'examSectionId', v_entry.exam_section_id
    ));

  return jsonb_build_object(
    'entryId', v_entry.id,
    'status', v_entry.status
  );
end;
$$;

create or replace function public.app_admin_list_catalog_entries(
  p_actor_id text,
  p_exam_section_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.app_admin_actor_is_admin(p_actor_id) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'entryId', c.id,
      'testId', t.id,
      'sourceId', t.source_id,
      'title', t.title,
      'testVersionId', v.id,
      'version', v.version,
      'examSectionId', s.id,
      'examSectionTitle', s.title,
      'status', c.status,
      'publishedAt', c.published_at,
      'publishedByName', p.username
    ) order by c.updated_at desc, t.title asc)
    from public.catalog_entries c
    join public.tests t on t.id = c.test_id
    join public.test_versions v on v.id = c.test_version_id
    join public.exam_sections s on s.id = c.exam_section_id
    left join public.profiles p on p.id = c.published_by
    where p_exam_section_id is null
      or p_exam_section_id = ''
      or c.exam_section_id = p_exam_section_id
  ), '[]'::jsonb);
end;
$$;

grant execute on function public.app_admin_create_exam_section(text, text, text, integer) to anon, authenticated;
grant execute on function public.app_admin_list_tests(text, text, integer, integer) to anon, authenticated;
grant execute on function public.app_admin_publish_catalog_entry(text, text, text, text) to anon, authenticated;
grant execute on function public.app_admin_unpublish_catalog_entry(text, text) to anon, authenticated;
grant execute on function public.app_admin_list_catalog_entries(text, text) to anon, authenticated;
