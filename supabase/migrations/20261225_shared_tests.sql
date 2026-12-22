-- Shared username test discovery over the normalized tables.
-- Replaces the legacy profile_backups snapshot lookup. No snapshot rows are
-- created or stored: discovery only reads active tests a profile imported.

create or replace function public.app_shared_test_search(p_username text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  with owner as (
    select id, username
    from public.profiles
    where lower(username) = lower(trim(p_username))
      and is_deleted = false
    limit 1
  ),
  latest as (
    select test_id, max(version) as version
    from public.test_versions
    group by test_id
  ),
  rows as (
    select
      t.source_id as "id",
      o.username as "ownerUsername",
      t.title,
      t.description,
      t.subject,
      t.category,
      t.difficulty,
      t.exam,
      v.duration_seconds as "durationSeconds",
      v.question_count as "questionCount",
      v.total_marks as "totalMarks",
      v.version,
      t.tags_json as tags,
      t.created_at as "createdAt",
      t.updated_at as "updatedAt"
    from owner o
    join public.test_imports i on i.imported_by = o.id
    join public.tests t on t.id = i.test_id
    join latest l on l.test_id = t.id
    join public.test_versions v on v.test_id = t.id and v.version = l.version
    where t.archived_at is null
      and not exists (
        select 1 from public.test_deletions d
        where d.user_id = o.id and d.test_id = t.id
      )
  )
  select case
    when not exists (select 1 from owner) then null
    else jsonb_build_object(
      'ownerUsername', (select username from owner),
      'tests', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'id', r."id",
            'ownerUsername', r."ownerUsername",
            'title', r.title,
            'description', r.description,
            'subject', r.subject,
            'category', r.category,
            'difficulty', r.difficulty,
            'exam', r.exam,
            'durationSeconds', r."durationSeconds",
            'questionCount', r."questionCount",
            'totalMarks', r."totalMarks",
            'version', r.version,
            'tags', r.tags,
            'createdAt', r."createdAt"
          )
          order by r."updatedAt" desc, r.title asc
        )
        from rows r
      ), '[]'::jsonb)
    )
  end;
$$;

create or replace function public.app_shared_tests_collection(p_username text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  with owner as (
    select id, username
    from public.profiles
    where lower(username) = lower(trim(p_username))
      and is_deleted = false
    limit 1
  ),
  latest as (
    select test_id, max(version) as version
    from public.test_versions
    group by test_id
  ),
  rows as (
    select
      t.source_id as "id",
      o.username as "ownerUsername",
      t.title,
      t.description,
      t.subject,
      t.category,
      t.difficulty,
      t.exam,
      v.duration_seconds as "durationSeconds",
      v.question_count as "questionCount",
      v.total_marks as "totalMarks",
      v.version,
      v.definition_json as definition,
      t.tags_json as tags,
      t.created_at as "createdAt",
      t.updated_at as "updatedAt"
    from owner o
    join public.test_imports i on i.imported_by = o.id
    join public.tests t on t.id = i.test_id
    join latest l on l.test_id = t.id
    join public.test_versions v on v.test_id = t.id and v.version = l.version
    where t.archived_at is null
      and not exists (
        select 1 from public.test_deletions d
        where d.user_id = o.id and d.test_id = t.id
      )
  )
  select case
    when not exists (select 1 from owner) then null
    else jsonb_build_object(
      'ownerUsername', (select username from owner),
      'tests', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'id', r."id",
            'ownerUsername', r."ownerUsername",
            'title', r.title,
            'description', r.description,
            'subject', r.subject,
            'category', r.category,
            'difficulty', r.difficulty,
            'exam', r.exam,
            'durationSeconds', r."durationSeconds",
            'questionCount', r."questionCount",
            'totalMarks', r."totalMarks",
            'version', r.version,
            'tags', r.tags,
            'createdAt', r."createdAt",
            'definition', r.definition
          )
          order by r."updatedAt" desc, r.title asc
        )
        from rows r
      ), '[]'::jsonb)
    )
  end;
$$;

create or replace function public.app_shared_test_get(p_username text, p_source_id text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  with owner as (
    select id, username
    from public.profiles
    where lower(username) = lower(trim(p_username))
      and is_deleted = false
    limit 1
  ),
  latest as (
    select test_id, max(version) as version
    from public.test_versions
    group by test_id
  )
  select jsonb_build_object(
    'id', t.source_id,
    'ownerUsername', o.username,
    'title', t.title,
    'description', t.description,
    'subject', t.subject,
    'category', t.category,
    'difficulty', t.difficulty,
    'exam', t.exam,
    'durationSeconds', v.duration_seconds,
    'questionCount', v.question_count,
    'totalMarks', v.total_marks,
    'version', v.version,
    'tags', t.tags_json,
    'createdAt', t.created_at,
    'definition', v.definition_json
  )
  from owner o
  join public.test_imports i on i.imported_by = o.id
  join public.tests t on t.id = i.test_id
  join latest l on l.test_id = t.id
  join public.test_versions v on v.test_id = t.id and v.version = l.version
  where t.source_id = p_source_id
    and t.archived_at is null
    and not exists (
      select 1 from public.test_deletions d
      where d.user_id = o.id and d.test_id = t.id
    )
  limit 1;
$$;

grant execute on function public.app_shared_test_search(text) to anon, authenticated;
grant execute on function public.app_shared_tests_collection(text) to anon, authenticated;
grant execute on function public.app_shared_test_get(text, text) to anon, authenticated;
