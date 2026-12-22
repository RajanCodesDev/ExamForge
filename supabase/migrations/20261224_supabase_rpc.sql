-- ExamForge security-definer RPC gateway (base functions).

create or replace function public.app_uid()
returns text
language sql
stable
as $$
  select auth.uid()::text;
$$;

create or replace function public.app_user_count()
returns integer
language sql
security definer
set search_path = public
as $$
  select count(*)::integer from public.profiles where is_deleted = false;
$$;

create or replace function public.app_user_create_password(
  p_id text,
  p_username text,
  p_email text,
  p_password_hash text,
  p_created_at text
)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles
    (id, username, email, role, created_at, updated_at, initials, profile_code, is_passwordless)
  values
    (p_id, p_username, p_email, 'student', p_created_at, p_created_at,
     upper(left(regexp_replace(p_username, '[^A-Za-z0-9]', '', 'g'), 2)),
     'P-' || upper(left(replace(p_id, '-', ''), 8)), false);
  insert into public.profile_credentials (user_id, password_hash, updated_at)
  values (p_id, p_password_hash, p_created_at);
  return 'student';
end;
$$;

create or replace function public.app_user_create_passwordless(
  p_id text,
  p_username text,
  p_email text,
  p_initials text,
  p_created_at text,
  p_pin_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_initials text;
begin
  v_initials := coalesce(nullif(trim(p_initials), ''), upper(left(regexp_replace(p_username, '[^A-Za-z0-9]', '', 'g'), 2)));
  if v_initials = '' then v_initials := 'EF'; end if;
  insert into public.profiles
    (id, username, email, role, created_at, updated_at, initials, profile_code, is_passwordless)
  values
    (p_id, p_username, p_email, 'student', p_created_at, p_created_at, v_initials,
     'P-' || upper(left(replace(p_id, '-', ''), 8)), true);
  insert into public.profile_credentials (user_id, pin_hash, updated_at)
  values (p_id, p_pin_hash, p_created_at);
  return jsonb_build_object(
    'id', p_id,
    'username', p_username,
    'email', p_email,
    'role', 'student',
    'createdAt', p_created_at,
    'initials', v_initials,
    'profileCode', 'P-' || upper(left(replace(p_id, '-', ''), 8)),
    'passwordless', true,
    'hasPin', p_pin_hash is not null,
    'pinHash', p_pin_hash,
    'targetPaper', null,
    'passwordHash', null
  );
end;
$$;

create or replace function public.app_user_find_by_id(p_id text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', p.id,
    'username', p.username,
    'email', p.email,
    'role', p.role,
    'createdAt', p.created_at,
    'initials', p.initials,
    'profileCode', p.profile_code,
    'passwordless', p.is_passwordless,
    'hasPin', c.pin_hash is not null,
    'pinHash', c.pin_hash,
    'targetPaper', p.target_paper,
    'passwordHash', c.password_hash
  )
  from public.profiles p
  left join public.profile_credentials c on c.user_id = p.id
  where p.id = p_id and p.is_deleted = false;
$$;

create or replace function public.app_user_find_by_username_or_email(p_identifier text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', p.id,
    'username', p.username,
    'email', p.email,
    'role', p.role,
    'createdAt', p.created_at,
    'initials', p.initials,
    'profileCode', p.profile_code,
    'passwordless', p.is_passwordless,
    'hasPin', c.pin_hash is not null,
    'pinHash', c.pin_hash,
    'targetPaper', p.target_paper,
    'passwordHash', c.password_hash
  )
  from public.profiles p
  left join public.profile_credentials c on c.user_id = p.id
  where (lower(p.username) = lower(p_identifier) or lower(p.email) = lower(p_identifier))
    and p.is_deleted = false
  limit 1;
$$;

create or replace function public.app_user_list_public()
returns jsonb
language sql
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'username', p.username,
    'email', p.email,
    'role', p.role,
    'createdAt', p.created_at,
    'initials', p.initials,
    'profileCode', p.profile_code,
    'passwordless', p.is_passwordless,
    'hasPin', c.pin_hash is not null,
    'targetPaper', p.target_paper
  ) order by p.created_at asc), '[]'::jsonb)
  from public.profiles p
  left join public.profile_credentials c on c.user_id = p.id
  where p.is_deleted = false;
$$;

create or replace function public.app_user_username_exists(p_username text)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where lower(username)=lower(p_username) and is_deleted=false);
$$;

create or replace function public.app_user_email_exists(p_email text)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where lower(email)=lower(p_email) and is_deleted=false);
$$;

create or replace function public.app_user_update_password(p_user_id text, p_password_hash text, p_updated_at text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare v_count integer;
begin
  update public.profiles set updated_at=p_updated_at where id=p_user_id and is_deleted=false;
  get diagnostics v_count = row_count;
  update public.profile_credentials set password_hash=p_password_hash, updated_at=p_updated_at where user_id=p_user_id;
  if v_count = 0 then raise exception 'account missing'; end if;
  return v_count;
end;
$$;

create or replace function public.app_user_update_pin(p_user_id text, p_pin_hash text, p_updated_at text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare v_count integer;
begin
  update public.profiles set updated_at=p_updated_at where id=p_user_id and is_deleted=false;
  get diagnostics v_count = row_count;
  update public.profile_credentials set pin_hash=p_pin_hash, updated_at=p_updated_at where user_id=p_user_id;
  if v_count = 0 then raise exception 'account missing'; end if;
  return v_count;
end;
$$;

create or replace function public.app_user_update_target_paper(p_user_id text, p_target_paper text, p_updated_at text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare v_count integer;
begin
  update public.profiles set target_paper=p_target_paper, updated_at=p_updated_at where id=p_user_id and is_deleted=false;
  get diagnostics v_count = row_count;
  if v_count = 0 then raise exception 'account missing'; end if;
  return v_count;
end;
$$;

create or replace function public.app_user_soft_delete(p_user_id text, p_updated_at text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare v_count integer;
begin
  update public.profiles
  set username='deleted-'||id,
      email='deleted-'||id||'@local.examforge',
      is_passwordless=false,
      is_deleted=true,
      updated_at=p_updated_at
  where id=p_user_id and is_deleted=false;
  get diagnostics v_count = row_count;
  update public.profile_credentials
  set password_hash='!deleted', pin_hash=null, updated_at=p_updated_at
  where user_id=p_user_id;
  if v_count = 0 then raise exception 'profile missing'; end if;
  return v_count;
end;
$$;

create or replace function public.app_settings_get(p_user_id text, p_key text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select value_json from public.user_settings where user_id=p_user_id and key=p_key;
$$;

create or replace function public.app_settings_set(p_user_id text, p_key text, p_value jsonb, p_updated_at text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.user_settings (user_id, key, value_json, updated_at)
  values (p_user_id, p_key, p_value, p_updated_at)
  on conflict (user_id, key) do update set value_json=excluded.value_json, updated_at=excluded.updated_at;
end;
$$;

create or replace function public.app_settings_remove(p_user_id text, p_key text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.user_settings where user_id=p_user_id and key=p_key;
$$;
create or replace function public.app_test_list_summaries(
  p_user_id text,
  p_test_id text default null,
  p_source_id text default null,
  p_search text default null,
  p_category text default null,
  p_subject text default null,
  p_difficulty text default null,
  p_exam text default null,
  p_include_archived boolean default false,
  p_include_unlinked boolean default false,
  p_include_deleted boolean default false
)
returns jsonb
language sql
security definer
set search_path = public
as $$
  with latest as (
    select test_id, max(version) as version
    from public.test_versions
    group by test_id
  ),
  agg as (
    select t.id,
      t.source_id as "sourceId",
      t.title,
      t.description,
      t.category,
      t.subject,
      t.difficulty,
      t.exam,
      t.tags_json as "tagsJson",
      t.archived_at as "archivedAt",
      t.created_at as "createdAt",
      t.updated_at as "updatedAt",
      lv.version as "latestVersion",
      lv.total_marks as "totalMarks",
      lv.duration_seconds as "durationSeconds",
      lv.question_count as "totalQuestions",
      lv.passing_marks as "passingMarks",
      (select count(*) from public.test_attempts a where a.test_id=t.id and a.user_id=p_user_id) as "attemptCount",
      (select max(r.percentage) from public.attempt_results r where r.test_id=t.id and r.user_id=p_user_id) as "bestScore",
      exists (select 1 from public.test_imports i where i.test_id=t.id and i.imported_by=p_user_id) as "importedByCurrentUser"
    from public.tests t
    join latest l on l.test_id=t.id
    join public.test_versions lv on lv.test_id=t.id and lv.version=l.version
    where (p_test_id is null or t.id=p_test_id)
      and (p_source_id is null or t.source_id=p_source_id)
      and (p_include_archived or t.archived_at is null)
      and (p_search is null or p_search='' or t.title ilike ('%'||p_search||'%') or t.description ilike ('%'||p_search||'%') or t.tags_json::text ilike ('%'||p_search||'%'))
      and (p_category is null or p_category='' or t.category=p_category)
      and (p_subject is null or p_subject='' or t.subject=p_subject)
      and (p_difficulty is null or p_difficulty='' or t.difficulty=p_difficulty)
      and (p_exam is null or p_exam='' or t.exam=p_exam)
      and (p_include_unlinked or exists (select 1 from public.test_imports link where link.test_id=t.id))
      and (p_include_deleted or not exists (select 1 from public.test_deletions d where d.test_id=t.id and d.user_id=p_user_id))
  )
  select coalesce(jsonb_agg(to_jsonb(agg) order by agg."updatedAt" desc, agg.title asc), '[]'::jsonb)
  from agg;
$$;

create or replace function public.app_test_get_versions(p_test_id text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', v.id,
    'testId', v.test_id,
    'version', v.version,
    'contentHash', v.content_hash,
    'definition', v.definition_json,
    'totalMarks', v.total_marks,
    'questionCount', v.question_count,
    'durationSeconds', v.duration_seconds,
    'passingMarks', v.passing_marks,
    'importedBy', v.imported_by,
    'createdAt', v.created_at
  ) order by v.version desc), '[]'::jsonb)
  from public.test_versions v
  where v.test_id=p_test_id;
$$;

create or replace function public.app_test_get_latest_version(p_test_id text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', v.id,
    'testId', v.test_id,
    'version', v.version,
    'contentHash', v.content_hash,
    'definition', v.definition_json,
    'totalMarks', v.total_marks,
    'questionCount', v.question_count,
    'durationSeconds', v.duration_seconds,
    'passingMarks', v.passing_marks,
    'importedBy', v.imported_by,
    'createdAt', v.created_at
  )
  from public.test_versions v
  where v.test_id=p_test_id
  order by v.version desc
  limit 1;
$$;

create or replace function public.app_test_get_version_by_id(p_version_id text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', v.id,
    'testId', v.test_id,
    'version', v.version,
    'contentHash', v.content_hash,
    'definition', v.definition_json,
    'totalMarks', v.total_marks,
    'questionCount', v.question_count,
    'durationSeconds', v.duration_seconds,
    'passingMarks', v.passing_marks,
    'importedBy', v.imported_by,
    'createdAt', v.created_at
  )
  from public.test_versions v
  where v.id=p_version_id;
$$;

create or replace function public.app_test_find_version_by_number(p_test_id text, p_version integer)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', v.id,
    'testId', v.test_id,
    'version', v.version,
    'contentHash', v.content_hash,
    'definition', v.definition_json,
    'totalMarks', v.total_marks,
    'questionCount', v.question_count,
    'durationSeconds', v.duration_seconds,
    'passingMarks', v.passing_marks,
    'importedBy', v.imported_by,
    'createdAt', v.created_at
  )
  from public.test_versions v
  where v.test_id=p_test_id and v.version=p_version;
$$;

create or replace function public.app_test_find_version_by_hash(p_test_id text, p_content_hash text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', v.id,
    'testId', v.test_id,
    'version', v.version,
    'contentHash', v.content_hash,
    'definition', v.definition_json,
    'totalMarks', v.total_marks,
    'questionCount', v.question_count,
    'durationSeconds', v.duration_seconds,
    'passingMarks', v.passing_marks,
    'importedBy', v.imported_by,
    'createdAt', v.created_at
  )
  from public.test_versions v
  where v.test_id=p_test_id and v.content_hash=p_content_hash;
$$;

create or replace function public.app_test_list_question_ids(p_version_id text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'sourceId', q.source_id) order by q.order_index), '[]'::jsonb)
  from public.questions q
  where q.test_version_id=p_version_id;
$$;

create or replace function public.app_test_set_archived(p_test_id text, p_archived_at text, p_updated_at text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.tests set archived_at=p_archived_at, updated_at=p_updated_at where id=p_test_id;
$$;

create or replace function public.app_test_set_exam(p_test_id text, p_exam text, p_updated_at text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.tests set exam=p_exam, updated_at=p_updated_at where id=p_test_id;
$$;

create or replace function public.app_test_remove_imports(p_user_id text, p_test_id text, p_deleted_at text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare v_count integer;
begin
  delete from public.test_imports where imported_by=p_user_id and test_id=p_test_id;
  get diagnostics v_count = row_count;
  insert into public.test_deletions (user_id, test_id, deleted_at)
  values (p_user_id, p_test_id, p_deleted_at)
  on conflict (user_id, test_id) do update set deleted_at=excluded.deleted_at;
  return v_count;
end;
$$;

create or replace function public.app_test_remove_imports_many(p_user_id text, p_test_ids jsonb, p_deleted_at text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare v_count integer;
begin
  delete from public.test_imports
  where imported_by=p_user_id
    and test_id in (select jsonb_array_elements_text(p_test_ids));
  get diagnostics v_count = row_count;
  insert into public.test_deletions (user_id, test_id, deleted_at)
  select p_user_id, x, p_deleted_at from jsonb_array_elements_text(p_test_ids) as x
  on conflict (user_id, test_id) do update set deleted_at=excluded.deleted_at;
  return v_count;
end;
$$;

create or replace function public.app_test_record_import(
  p_test_id text,
  p_test_version_id text,
  p_imported_by text,
  p_content_hash text,
  p_warnings jsonb,
  p_created_at text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.test_deletions where user_id=p_imported_by and test_id=p_test_id;
  insert into public.test_imports (id, test_id, test_version_id, imported_by, content_hash, warnings_json, created_at)
  select gen_random_uuid()::text, p_test_id, p_test_version_id, p_imported_by, p_content_hash, p_warnings, p_created_at
  where not exists (
    select 1 from public.test_imports
    where test_id=p_test_id and test_version_id=p_test_version_id and imported_by=p_imported_by
  );
end;
$$;

create or replace function public.app_test_list_imports(p_limit integer default 100)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', i.id,
    'testId', i.test_id,
    'testVersionId', i.test_version_id,
    'testTitle', t.title,
    'version', v.version,
    'contentHash', i.content_hash,
    'importedBy', i.imported_by,
    'importedByName', u.username,
    'warnings', i.warnings_json,
    'createdAt', i.created_at
  ) order by i.created_at desc), '[]'::jsonb)
  from public.test_imports i
  join public.tests t on t.id=i.test_id
  join public.test_versions v on v.id=i.test_version_id
  join public.profiles u on u.id=i.imported_by
  limit p_limit;
$$;

create or replace function public.app_test_list_subjects()
returns jsonb
language sql
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(s.subject order by s.subject), '[]'::jsonb)
  from (
    select distinct t.subject
    from public.tests t
    where t.archived_at is null
      and exists (select 1 from public.test_imports i where i.test_id=t.id)
  ) s;
$$;
-- append import functions

create or replace function public.app_test_record_import(
  p_test_id text,
  p_test_version_id text,
  p_imported_by text,
  p_content_hash text,
  p_warnings jsonb,
  p_created_at text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.test_deletions where user_id=p_imported_by and test_id=p_test_id;
  insert into public.test_imports (id, test_id, test_version_id, imported_by, content_hash, warnings_json, created_at)
  select gen_random_uuid()::text, p_test_id, p_test_version_id, p_imported_by, p_content_hash, p_warnings, p_created_at
  where not exists (
    select 1 from public.test_imports
    where test_id=p_test_id and test_version_id=p_test_version_id and imported_by=p_imported_by
  );
end;
$$;

create or replace function public.app_test_import_definition(
  p_definition jsonb,
  p_content_hash text,
  p_imported_by text,
  p_warnings jsonb,
  p_created_at text,
  p_link_import boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_source_id text := p_definition->>'id';
  v_title text := p_definition->>'title';
  v_description text := coalesce(p_definition->>'description', '');
  v_category text := p_definition->>'category';
  v_subject text := p_definition->>'subject';
  v_difficulty text := p_definition->>'difficulty';
  v_version integer := (p_definition->>'version')::integer;
  v_duration integer := (p_definition->>'durationSeconds')::integer;
  v_passing numeric := coalesce((p_definition->>'passingMarks')::numeric, 0);
  v_tags jsonb := coalesce(p_definition->'tags', '[]'::jsonb);
  v_exam text := p_definition->>'exam';
  v_test_id text;
  v_test_version_id text := gen_random_uuid()::text;
  v_total_marks numeric := 0;
  v_question_count integer := 0;
  v_section jsonb;
  v_question jsonb;
  v_section_id text;
  v_section_index integer := 0;
  v_global_q integer := 0;
  v_section_marks numeric;
begin
  select id into v_test_id from public.tests where source_id=v_source_id;
  if v_test_id is null then
    v_test_id := gen_random_uuid()::text;
    insert into public.tests
      (id, source_id, title, description, category, subject, difficulty, exam, tags_json, archived_at, created_at, updated_at)
    values
      (v_test_id, v_source_id, v_title, v_description, v_category, v_subject, v_difficulty,
       case when v_exam in ('ASRB Prelims','ASRB Mains','NET English') then v_exam else null end,
       v_tags, null, p_created_at, p_created_at);
  else
    update public.tests
    set title=v_title, description=v_description, category=v_category, subject=v_subject,
        difficulty=v_difficulty, exam=case when v_exam in ('ASRB Prelims','ASRB Mains','NET English') then v_exam else exam end,
        tags_json=v_tags, updated_at=p_created_at
    where id=v_test_id;
  end if;

  -- total marks
  for v_section in select * from jsonb_array_elements(p_definition->'sections')
  loop
    for v_question in select * from jsonb_array_elements(v_section->'questions')
    loop
      v_total_marks := v_total_marks + coalesce((v_question->>'marks')::numeric, 0);
      v_question_count := v_question_count + 1;
    end loop;
  end loop;

  insert into public.test_versions
    (id, test_id, version, content_hash, definition_json, total_marks, question_count, duration_seconds, passing_marks, imported_by, created_at)
  values
    (v_test_version_id, v_test_id, v_version, p_content_hash, p_definition, v_total_marks, v_question_count, v_duration, v_passing, p_imported_by, p_created_at);

  for v_section in select * from jsonb_array_elements(p_definition->'sections')
  loop
    v_section_id := gen_random_uuid()::text;
    v_section_marks := 0;
    for v_question in select * from jsonb_array_elements(v_section->'questions')
    loop
      v_section_marks := v_section_marks + coalesce((v_question->>'marks')::numeric, 0);
    end loop;
    insert into public.test_sections
      (id, test_version_id, source_id, title, description, order_index, question_count, total_marks)
    values
      (v_section_id, v_test_version_id, v_section->>'id', v_section->>'title', v_section->>'description',
       v_section_index, jsonb_array_length(v_section->'questions'), v_section_marks);
    for v_question in select * from jsonb_array_elements(v_section->'questions')
    loop
      insert into public.questions
        (id, test_version_id, section_id, source_id, type, order_index, marks, negative_marks, snapshot_json)
      values
        (gen_random_uuid()::text, v_test_version_id, v_section_id, v_question->>'id', v_question->>'type',
         v_global_q, (v_question->>'marks')::numeric, coalesce((v_question->>'negativeMarks')::numeric,0), v_question);
      v_global_q := v_global_q + 1;
    end loop;
    v_section_index := v_section_index + 1;
  end loop;

  if p_link_import then
    delete from public.test_deletions where user_id=p_imported_by and test_id=v_test_id;
    insert into public.test_imports
      (id, test_id, test_version_id, imported_by, content_hash, warnings_json, created_at)
    values
      (gen_random_uuid()::text, v_test_id, v_test_version_id, p_imported_by, p_content_hash, p_warnings, p_created_at);
  end if;

  return jsonb_build_object('testId', v_test_id, 'testVersionId', v_test_version_id, 'version', v_version);
end;
$$;

-- Daily Quiz cache RPCs

create or replace function public.app_daily_quiz_cache_get(p_date text, p_paper text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'date', quiz_date,
    'paper', paper,
    'testId', test_id,
    'testVersionId', test_version_id,
    'revision', revision,
    'fetchedAt', fetched_at
  )
  from public.daily_quiz_cache
  where quiz_date = p_date and paper = p_paper;
$$;

create or replace function public.app_daily_quiz_cache_get_latest(p_paper text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'date', quiz_date,
    'paper', paper,
    'testId', test_id,
    'testVersionId', test_version_id,
    'revision', revision,
    'fetchedAt', fetched_at
  )
  from public.daily_quiz_cache
  where paper = p_paper
  order by quiz_date desc
  limit 1;
$$;

create or replace function public.app_daily_quiz_cache_save(
  p_date text,
  p_paper text,
  p_test_id text,
  p_test_version_id text,
  p_revision integer,
  p_fetched_at text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.daily_quiz_cache (quiz_date, paper, test_id, test_version_id, revision, fetched_at)
  values (p_date, p_paper, p_test_id, p_test_version_id, p_revision, p_fetched_at)
  on conflict (quiz_date, paper) do update
    set test_id = excluded.test_id,
        test_version_id = excluded.test_version_id,
        revision = excluded.revision,
        fetched_at = excluded.fetched_at;
end;
$$;

-- Leaderboard RPC

create or replace function public.app_leaderboard_list(
  p_test_id text default null,
  p_subject text default null,
  p_from text default null,
  p_to text default null
)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'attemptId', r.attempt_id,
    'userId', r.user_id,
    'username', p.username,
    'testId', r.test_id,
    'testTitle', t.title,
    'totalScore', r.total_score,
    'maxScore', r.max_score,
    'percentage', r.percentage,
    'accuracy', r.accuracy,
    'timeTakenSeconds', r.time_taken_seconds,
    'createdAt', r.created_at
  ) order by r.percentage desc, r.time_taken_seconds asc), '[]'::jsonb)
  from public.attempt_results r
  join public.profiles p on p.id = r.user_id
  join public.tests t on t.id = r.test_id
  where (p_test_id is null or r.test_id = p_test_id)
    and (p_subject is null or p_subject = '' or t.subject = p_subject)
    and (p_from is null or p_from = '' or r.created_at >= p_from)
    and (p_to is null or p_to = '' or r.created_at <= p_to);
$$;

-- Attempt RPCs

create or replace function public.app_attempt_find_in_progress(p_user_id text, p_test_id text default null)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', a.id,
    'userId', a.user_id,
    'testId', a.test_id,
    'testVersionId', a.test_version_id,
    'status', a.status,
    'startedAt', a.started_at,
    'deadlineAt', a.deadline_at,
    'durationSeconds', a.duration_seconds,
    'submittedAt', a.submitted_at,
    'submittedVia', a.submitted_via,
    'timeTakenSeconds', a.time_taken_seconds,
    'pausedAt', a.paused_at,
    'pausedSeconds', a.paused_seconds,
    'currentQuestionIndex', a.current_question_index,
    'lastActivityAt', a.last_activity_at,
    'createdAt', a.created_at
  )
  from public.test_attempts a
  where a.user_id = p_user_id
    and a.status = 'in_progress'
    and (p_test_id is null or p_test_id = '' or a.test_id = p_test_id)
  order by a.last_activity_at desc
  limit 1;
$$;

create or replace function public.app_attempt_get_by_id(p_attempt_id text, p_user_id text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', a.id,
    'userId', a.user_id,
    'testId', a.test_id,
    'testVersionId', a.test_version_id,
    'status', a.status,
    'startedAt', a.started_at,
    'deadlineAt', a.deadline_at,
    'durationSeconds', a.duration_seconds,
    'submittedAt', a.submitted_at,
    'submittedVia', a.submitted_via,
    'timeTakenSeconds', a.time_taken_seconds,
    'pausedAt', a.paused_at,
    'pausedSeconds', a.paused_seconds,
    'currentQuestionIndex', a.current_question_index,
    'lastActivityAt', a.last_activity_at,
    'createdAt', a.created_at
  )
  from public.test_attempts a
  where a.id = p_attempt_id and a.user_id = p_user_id;
$$;

create or replace function public.app_attempt_create(p_attempt jsonb, p_answers jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_answer jsonb;
begin
  insert into public.test_attempts
    (id, user_id, test_id, test_version_id, status, started_at, deadline_at, duration_seconds,
     submitted_at, submitted_via, time_taken_seconds, paused_at, paused_seconds,
     current_question_index, last_activity_at, created_at)
  values
    (p_attempt->>'id',
     p_attempt->>'userId',
     p_attempt->>'testId',
     p_attempt->>'testVersionId',
     'in_progress',
     p_attempt->>'startedAt',
     p_attempt->>'deadlineAt',
     (p_attempt->>'durationSeconds')::integer,
     null, null, null,
     null,
     coalesce((p_attempt->>'pausedSeconds')::integer, 0),
     coalesce((p_attempt->>'currentQuestionIndex')::integer, 0),
     p_attempt->>'lastActivityAt',
     p_attempt->>'createdAt');

  for v_answer in select * from jsonb_array_elements(coalesce(p_answers, '[]'::jsonb))
  loop
    insert into public.attempt_answers
      (id, attempt_id, question_id, source_question_id, position, answer_json,
       is_marked, is_visited, question_snapshot_json, created_at, updated_at)
    values
      (v_answer->>'id',
       p_attempt->>'id',
       v_answer->>'questionId',
       coalesce(v_answer->'questionSnapshot'->>'id', v_answer->>'sourceQuestionId'),
       (v_answer->>'position')::integer,
       null,
       coalesce((v_answer->>'isMarked')::boolean, false),
       coalesce((v_answer->>'isVisited')::boolean, false),
       coalesce(v_answer->'questionSnapshot', '{}'::jsonb),
       p_attempt->>'startedAt',
       p_attempt->>'startedAt');
  end loop;

  update public.attempt_answers
  set is_visited = true
  where attempt_id = p_attempt->>'id' and position = 0;
end;
$$;

create or replace function public.app_attempt_get_context(p_attempt_id text, p_user_id text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'attempt', (select jsonb_build_object(
      'id', a.id,
      'userId', a.user_id,
      'testId', a.test_id,
      'testVersionId', a.test_version_id,
      'status', a.status,
      'startedAt', a.started_at,
      'deadlineAt', a.deadline_at,
      'durationSeconds', a.duration_seconds,
      'submittedAt', a.submitted_at,
      'submittedVia', a.submitted_via,
      'timeTakenSeconds', a.time_taken_seconds,
      'pausedAt', a.paused_at,
      'pausedSeconds', a.paused_seconds,
      'currentQuestionIndex', a.current_question_index,
      'lastActivityAt', a.last_activity_at,
      'createdAt', a.created_at
    ) from public.test_attempts a where a.id = p_attempt_id and a.user_id = p_user_id),
    'test', (select jsonb_build_object(
      'id', t.id,
      'sourceId', t.source_id,
      'title', t.title,
      'description', t.description,
      'category', t.category,
      'subject', t.subject,
      'difficulty', t.difficulty,
      'exam', t.exam,
      'tags', t.tags_json,
      'archivedAt', t.archived_at,
      'latestVersion', v.version,
      'totalQuestions', v.question_count,
      'durationSeconds', v.duration_seconds,
      'totalMarks', v.total_marks,
      'passingMarks', v.passing_marks,
      'createdAt', t.created_at,
      'updatedAt', t.updated_at,
      'attemptCount', (select count(*) from public.test_attempts x where x.test_id = t.id and x.user_id = p_user_id),
      'bestScore', (select max(r.percentage) from public.attempt_results r where r.test_id = t.id and r.user_id = p_user_id),
      'importedByCurrentUser', exists (select 1 from public.test_imports i where i.test_id = t.id and i.imported_by = p_user_id)
    ) from public.test_attempts a join public.tests t on t.id = a.test_id join public.test_versions v on v.id = a.test_version_id where a.id = p_attempt_id and a.user_id = p_user_id),
    'testVersion', (select jsonb_build_object(
      'id', v.id,
      'testId', v.test_id,
      'version', v.version,
      'contentHash', v.content_hash,
      'definition', v.definition_json,
      'totalMarks', v.total_marks,
      'questionCount', v.question_count,
      'durationSeconds', v.duration_seconds,
      'passingMarks', v.passing_marks,
      'importedBy', v.imported_by,
      'createdAt', v.created_at
    ) from public.test_attempts a join public.test_versions v on v.id = a.test_version_id where a.id = p_attempt_id and a.user_id = p_user_id),
    'answers', coalesce((select jsonb_agg(jsonb_build_object(
      'id', aa.id,
      'attemptId', aa.attempt_id,
      'questionId', aa.question_id,
      'position', aa.position,
      'answer', aa.answer_json,
      'isMarked', aa.is_marked,
      'isVisited', aa.is_visited,
      'questionSnapshot', aa.question_snapshot_json,
      'updatedAt', aa.updated_at
    ) order by aa.position) from public.attempt_answers aa where aa.attempt_id = p_attempt_id), '[]'::jsonb)
  )
  where exists (select 1 from public.test_attempts a where a.id = p_attempt_id and a.user_id = p_user_id);
$$;

create or replace function public.app_attempt_save_progress(
  p_attempt_id text,
  p_user_id text,
  p_source_question_id text,
  p_answer_json jsonb,
  p_is_marked boolean,
  p_is_visited boolean,
  p_current_question_index integer,
  p_updated_at text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_answer_changes integer := 0;
  v_attempt_changes integer := 0;
begin
  update public.attempt_answers
  set answer_json = p_answer_json,
      is_marked = p_is_marked,
      is_visited = p_is_visited,
      updated_at = p_updated_at
  where attempt_id = p_attempt_id
    and source_question_id = p_source_question_id
    and exists (select 1 from public.test_attempts where id = p_attempt_id and user_id = p_user_id and status = 'in_progress');
  get diagnostics v_answer_changes = row_count;

  update public.test_attempts
  set current_question_index = p_current_question_index,
      last_activity_at = p_updated_at
  where id = p_attempt_id and user_id = p_user_id and status = 'in_progress';
  get diagnostics v_attempt_changes = row_count;

  return jsonb_build_object('answerChanges', v_answer_changes, 'attemptChanges', v_attempt_changes);
end;
$$;

create or replace function public.app_attempt_pause(p_attempt_id text, p_user_id text, p_paused_at text)
returns integer
language sql
security definer
set search_path = public
as $$
  with updated as (
    update public.test_attempts
    set paused_at = p_paused_at, last_activity_at = p_paused_at
    where id = p_attempt_id and user_id = p_user_id and status = 'in_progress' and paused_at is null
    returning 1
  )
  select count(*)::integer from updated;
$$;

create or replace function public.app_attempt_resume(
  p_attempt_id text,
  p_user_id text,
  p_expected_paused_at text,
  p_deadline_at text,
  p_paused_seconds integer,
  p_resumed_at text
)
returns integer
language sql
security definer
set search_path = public
as $$
  with updated as (
    update public.test_attempts
    set paused_at = null,
        deadline_at = p_deadline_at,
        paused_seconds = p_paused_seconds,
        last_activity_at = p_resumed_at
    where id = p_attempt_id and user_id = p_user_id and status = 'in_progress' and paused_at = p_expected_paused_at
    returning 1
  )
  select count(*)::integer from updated;
$$;

create or replace function public.app_attempt_extend_time(
  p_attempt_id text,
  p_user_id text,
  p_deadline_at text,
  p_duration_seconds integer,
  p_extended_at text
)
returns integer
language sql
security definer
set search_path = public
as $$
  with updated as (
    update public.test_attempts
    set deadline_at = p_deadline_at,
        duration_seconds = p_duration_seconds,
        last_activity_at = p_extended_at
    where id = p_attempt_id and user_id = p_user_id and status = 'in_progress'
    returning 1
  )
  select count(*)::integer from updated;
$$;

create or replace function public.app_attempt_submit(
  p_attempt_id text,
  p_user_id text,
  p_result jsonb,
  p_submitted_at text,
  p_submitted_via text,
  p_time_taken_seconds integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result_changes integer := 0;
  v_attempt_changes integer := 0;
begin
  insert into public.attempt_results
    (id, attempt_id, user_id, test_id, test_version_id, total_score, max_score, percentage,
     correct_count, incorrect_count, unanswered_count, accuracy, time_taken_seconds,
     section_stats_json, topic_stats_json, question_results_json, created_at)
  select
    p_result->>'id',
    p_attempt_id,
    p_user_id,
    p_result->>'testId',
    p_result->>'testVersionId',
    (p_result->>'totalScore')::double precision,
    (p_result->>'maxScore')::double precision,
    (p_result->>'percentage')::double precision,
    (p_result->>'correctCount')::integer,
    (p_result->>'incorrectCount')::integer,
    (p_result->>'unansweredCount')::integer,
    (p_result->>'accuracy')::double precision,
    coalesce((p_result->>'timeTakenSeconds')::integer, p_time_taken_seconds),
    p_result->'sectionStats',
    p_result->'topicStats',
    p_result->'questionResults',
    p_result->>'createdAt'
  where exists (select 1 from public.test_attempts where id = p_attempt_id and user_id = p_user_id and status = 'in_progress');
  get diagnostics v_result_changes = row_count;

  update public.test_attempts
  set status = 'submitted',
      submitted_at = p_submitted_at,
      submitted_via = p_submitted_via,
      time_taken_seconds = p_time_taken_seconds,
      last_activity_at = p_submitted_at
  where id = p_attempt_id and user_id = p_user_id and status = 'in_progress';
  get diagnostics v_attempt_changes = row_count;

  return jsonb_build_object('resultChanges', v_result_changes, 'attemptChanges', v_attempt_changes);
end;
$$;

create or replace function public.app_attempt_list_history(p_user_id text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'attemptId', a.id,
    'testId', a.test_id,
    'testTitle', coalesce(v.definition_json->>'title', t.title),
    'subject', coalesce(v.definition_json->>'subject', t.subject),
    'testVersion', v.version,
    'status', a.status,
    'totalScore', r.total_score,
    'maxScore', r.max_score,
    'percentage', r.percentage,
    'accuracy', r.accuracy,
    'timeTakenSeconds', r.time_taken_seconds,
    'submittedAt', a.submitted_at,
    'startedAt', a.started_at
  ) order by a.started_at desc, a.id desc), '[]'::jsonb)
  from public.test_attempts a
  join public.tests t on t.id = a.test_id
  join public.test_versions v on v.id = a.test_version_id
  left join public.attempt_results r on r.attempt_id = a.id
  where a.user_id = p_user_id;
$$;

create or replace function public.app_attempt_list_history_page(
  p_user_id text,
  p_status text default null,
  p_search text default null,
  p_limit integer default 25,
  p_offset integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit,25),1),100);
  v_offset integer := greatest(coalesce(p_offset,0),0);
  v_items jsonb;
  v_total bigint;
begin
  select count(*) into v_total
  from public.test_attempts a
  join public.tests t on t.id = a.test_id
  join public.test_versions v on v.id = a.test_version_id
  where a.user_id = p_user_id
    and (p_status is null or p_status = '' or p_status = 'all' or a.status = p_status)
    and (p_search is null or p_search = '' or
         coalesce(v.definition_json->>'title', t.title) ilike ('%'||p_search||'%') or
         coalesce(v.definition_json->>'subject', t.subject) ilike ('%'||p_search||'%'));

  select coalesce(jsonb_agg(jsonb_build_object(
    'attemptId', a.id,
    'testId', a.test_id,
    'testTitle', coalesce(v.definition_json->>'title', t.title),
    'subject', coalesce(v.definition_json->>'subject', t.subject),
    'testVersion', v.version,
    'status', a.status,
    'totalScore', r.total_score,
    'maxScore', r.max_score,
    'percentage', r.percentage,
    'accuracy', r.accuracy,
    'timeTakenSeconds', r.time_taken_seconds,
    'submittedAt', a.submitted_at,
    'startedAt', a.started_at
  ) order by a.started_at desc, a.id desc), '[]'::jsonb) into v_items
  from (
    select a.id
    from public.test_attempts a
    join public.tests t on t.id = a.test_id
    join public.test_versions v on v.id = a.test_version_id
    where a.user_id = p_user_id
      and (p_status is null or p_status = '' or p_status = 'all' or a.status = p_status)
      and (p_search is null or p_search = '' or
           coalesce(v.definition_json->>'title', t.title) ilike ('%'||p_search||'%') or
           coalesce(v.definition_json->>'subject', t.subject) ilike ('%'||p_search||'%'))
    order by a.started_at desc, a.id desc
    limit v_limit offset v_offset
  ) q
  join public.test_attempts a on a.id = q.id
  join public.tests t on t.id = a.test_id
  join public.test_versions v on v.id = a.test_version_id
  left join public.attempt_results r on r.attempt_id = a.id;

  return jsonb_build_object('items', v_items, 'total', v_total, 'limit', v_limit, 'offset', v_offset);
end;
$$;

create or replace function public.app_attempt_list_in_progress(p_user_id text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'attempt', jsonb_build_object(
      'id', a.id,
      'userId', a.user_id,
      'testId', a.test_id,
      'testVersionId', a.test_version_id,
      'status', a.status,
      'startedAt', a.started_at,
      'deadlineAt', a.deadline_at,
      'durationSeconds', a.duration_seconds,
      'submittedAt', a.submitted_at,
      'submittedVia', a.submitted_via,
      'timeTakenSeconds', a.time_taken_seconds,
      'pausedAt', a.paused_at,
      'pausedSeconds', a.paused_seconds,
      'currentQuestionIndex', a.current_question_index,
      'lastActivityAt', a.last_activity_at,
      'createdAt', a.created_at
    ),
    'test', jsonb_build_object(
      'id', t.id,
      'sourceId', t.source_id,
      'title', t.title,
      'description', t.description,
      'category', t.category,
      'subject', t.subject,
      'difficulty', t.difficulty,
      'exam', t.exam,
      'tags', t.tags_json,
      'archivedAt', t.archived_at,
      'latestVersion', v.version,
      'totalQuestions', v.question_count,
      'durationSeconds', v.duration_seconds,
      'totalMarks', v.total_marks,
      'passingMarks', v.passing_marks,
      'createdAt', t.created_at,
      'updatedAt', t.updated_at,
      'attemptCount', (select count(*) from public.test_attempts x where x.test_id = t.id and x.user_id = p_user_id),
      'bestScore', (select max(r.percentage) from public.attempt_results r where r.test_id = t.id and r.user_id = p_user_id),
      'importedByCurrentUser', exists (select 1 from public.test_imports i where i.test_id = t.id and i.imported_by = p_user_id)
    )
  ) order by a.last_activity_at desc), '[]'::jsonb)
  from public.test_attempts a
  join public.tests t on t.id = a.test_id
  join public.test_versions v on v.id = a.test_version_id
  where a.user_id = p_user_id and a.status = 'in_progress';
$$;

create or replace function public.app_attempt_get_result(p_attempt_id text, p_user_id text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', r.id,
    'attemptId', r.attempt_id,
    'userId', r.user_id,
    'testId', r.test_id,
    'testVersionId', r.test_version_id,
    'totalScore', r.total_score,
    'maxScore', r.max_score,
    'percentage', r.percentage,
    'correctCount', r.correct_count,
    'incorrectCount', r.incorrect_count,
    'unansweredCount', r.unanswered_count,
    'accuracy', r.accuracy,
    'timeTakenSeconds', r.time_taken_seconds,
    'sectionStats', r.section_stats_json,
    'topicStats', r.topic_stats_json,
    'questionResults', r.question_results_json,
    'createdAt', r.created_at
  )
  from public.attempt_results r
  where r.attempt_id = p_attempt_id and r.user_id = p_user_id;
$$;

create or replace function public.app_attempt_list_result_details(p_user_id text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'attemptId', r.attempt_id,
    'userId', r.user_id,
    'testId', r.test_id,
    'testVersionId', r.test_version_id,
    'totalScore', r.total_score,
    'maxScore', r.max_score,
    'percentage', r.percentage,
    'correctCount', r.correct_count,
    'incorrectCount', r.incorrect_count,
    'unansweredCount', r.unanswered_count,
    'accuracy', r.accuracy,
    'timeTakenSeconds', r.time_taken_seconds,
    'sectionStats', r.section_stats_json,
    'topicStats', r.topic_stats_json,
    'questionResults', r.question_results_json,
    'createdAt', r.created_at,
    'testTitle', coalesce(v.definition_json->>'title', t.title),
    'subject', coalesce(v.definition_json->>'subject', t.subject),
    'testVersion', v.version
  ) order by r.created_at asc, r.attempt_id asc), '[]'::jsonb)
  from public.attempt_results r
  join public.tests t on t.id = r.test_id
  join public.test_versions v on v.id = r.test_version_id
  where r.user_id = p_user_id;
$$;

create or replace function public.app_attempt_debug_set_times(p_attempt_id text, p_started_at text, p_deadline_at text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.test_attempts set started_at = p_started_at, deadline_at = p_deadline_at where id = p_attempt_id;
$$;

create or replace function public.app_attempt_debug_set_status(p_attempt_id text, p_status text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.test_attempts set status = p_status where id = p_attempt_id;
$$;

-- Allow clients to call the RPC gateway.
grant execute on all functions in schema public to anon, authenticated;
