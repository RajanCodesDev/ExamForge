-- Curated Exam Library catalog.
-- Separate from a profile's personal library (test_imports): a catalog entry
-- publishes an immutable test version under an exam section for everyone.

create table if not exists public.exam_sections (
  id text primary key,
  title text not null,
  sort_order integer not null default 0
);

insert into public.exam_sections (id, title, sort_order)
values
  ('ASRB Prelims', 'ASRB Prelims', 1),
  ('ASRB Mains', 'ASRB Mains', 2),
  ('NET English', 'NET English', 3)
on conflict (id) do update
set title = excluded.title, sort_order = excluded.sort_order;

create table if not exists public.catalog_entries (
  id text primary key default gen_random_uuid()::text,
  test_id text not null references public.tests (id) on delete restrict,
  test_version_id text not null references public.test_versions (id) on delete restrict,
  exam_section_id text not null references public.exam_sections (id) on delete restrict,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  published_by text references public.profiles (id) on delete set null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (test_id, test_version_id, exam_section_id)
);

create index if not exists idx_catalog_entries_exam_status
  on public.catalog_entries (exam_section_id, status, published_at desc);
create index if not exists idx_catalog_entries_test
  on public.catalog_entries (test_id);

alter table public.exam_sections enable row level security;
alter table public.catalog_entries enable row level security;

revoke all on table public.exam_sections from anon, authenticated;
revoke all on table public.catalog_entries from anon, authenticated;

-- Read-only catalog RPCs. Admin writes are intentionally not exposed to the
-- client yet; they will be added behind server-side authorization in the auth
-- migration. Publishing currently uses the Supabase SQL editor / service role.

create or replace function public.app_exam_sections_list()
returns jsonb
language sql
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id,
    'title', s.title,
    'sortOrder', s.sort_order
  ) order by s.sort_order, s.title), '[]'::jsonb)
  from public.exam_sections s;
$$;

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
    'exam', c.exam_section_id,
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
    'exam', c.exam_section_id,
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
  where c.id = p_entry_id
    and c.status = 'published';
$$;

grant execute on function public.app_exam_sections_list() to anon, authenticated;
grant execute on function public.app_catalog_list(text) to anon, authenticated;
grant execute on function public.app_catalog_get(text) to anon, authenticated;
