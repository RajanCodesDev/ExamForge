-- ExamForge normalized Supabase Postgres schema.
--
-- Supabase Postgres is the single source of truth for profiles, tests, versions,
-- attempts, results, settings, and Daily Quiz cache pointers. Every client mutation
-- goes through the security-definer RPC functions in the following migration; the
-- table grants below only expose the reads that RLS policies allow.

create table if not exists public.profiles (
  id text primary key,
  username text not null,
  email text not null,
  role text not null default 'student' check (role in ('admin', 'student')),
  created_at text not null,
  updated_at text not null,
  initials text not null,
  profile_code text not null unique,
  is_passwordless boolean not null default false,
  is_deleted boolean not null default false,
  target_paper text check (target_paper is null or target_paper in ('ASRB Prelims', 'ASRB Mains'))
);

create unique index if not exists idx_profiles_username_active
  on public.profiles (lower(username)) where is_deleted = false;
create unique index if not exists idx_profiles_email_active
  on public.profiles (lower(email)) where is_deleted = false;
create index if not exists idx_profiles_created_at on public.profiles (created_at);

comment on table public.profiles is
  'ExamForge profiles. The id matches auth.users.id; soft-deleted rows stay for history.';

-- Credentials never leave the server. The profile-auth Edge Function reads and writes
-- this table with the service-role key; clients have no policies on it.
create table if not exists public.profile_credentials (
  user_id text primary key references public.profiles (id) on delete restrict,
  password_hash text,
  pin_hash text,
  updated_at text not null
);

create table if not exists public.tests (
  id text primary key,
  source_id text not null unique,
  title text not null,
  description text not null default '',
  category text not null,
  subject text not null,
  difficulty text not null check (difficulty in ('easy', 'medium', 'hard')),
  exam text check (exam is null or exam in ('ASRB Prelims', 'ASRB Mains', 'NET English')),
  tags_json jsonb not null default '[]'::jsonb,
  archived_at text,
  created_at text not null,
  updated_at text not null
);

create index if not exists idx_tests_archived on public.tests (archived_at);
create index if not exists idx_tests_subject on public.tests (subject);
create index if not exists idx_tests_exam on public.tests (exam);

create table if not exists public.test_versions (
  id text primary key,
  test_id text not null references public.tests (id) on delete restrict,
  version integer not null check (version >= 1),
  content_hash text not null,
  definition_json jsonb not null,
  total_marks double precision not null check (total_marks >= 0),
  question_count integer not null check (question_count >= 0),
  duration_seconds integer not null check (duration_seconds > 0),
  passing_marks double precision not null default 0 check (passing_marks >= 0),
  imported_by text not null references public.profiles (id) on delete restrict,
  created_at text not null,
  unique (test_id, version),
  unique (test_id, content_hash)
);

create index if not exists idx_test_versions_test on public.test_versions (test_id, version desc);

create table if not exists public.test_sections (
  id text primary key,
  test_version_id text not null references public.test_versions (id) on delete restrict,
  source_id text not null,
  title text not null,
  description text,
  order_index integer not null check (order_index >= 0),
  question_count integer not null check (question_count >= 0),
  total_marks double precision not null check (total_marks >= 0),
  unique (test_version_id, source_id)
);

create index if not exists idx_test_sections_version
  on public.test_sections (test_version_id, order_index);

create table if not exists public.questions (
  id text primary key,
  test_version_id text not null references public.test_versions (id) on delete restrict,
  section_id text not null references public.test_sections (id) on delete restrict,
  source_id text not null,
  type text not null check (type in (
    'single_choice', 'multiple_choice', 'true_false',
    'assertion_reason', 'match_the_following', 'ordering'
  )),
  order_index integer not null check (order_index >= 0),
  marks double precision not null check (marks > 0),
  negative_marks double precision not null default 0 check (negative_marks >= 0),
  snapshot_json jsonb not null,
  unique (test_version_id, source_id)
);

create index if not exists idx_questions_version on public.questions (test_version_id, order_index);
create index if not exists idx_questions_section on public.questions (section_id);

create table if not exists public.test_attempts (
  id text primary key,
  user_id text not null references public.profiles (id) on delete restrict,
  test_id text not null references public.tests (id) on delete restrict,
  test_version_id text not null references public.test_versions (id) on delete restrict,
  status text not null default 'in_progress' check (status in ('in_progress', 'submitted', 'abandoned')),
  started_at text not null,
  deadline_at text not null,
  duration_seconds integer not null check (duration_seconds > 0),
  submitted_at text,
  submitted_via text check (submitted_via in ('manual', 'timer')),
  time_taken_seconds integer,
  paused_at text,
  paused_seconds integer not null default 0 check (paused_seconds >= 0),
  current_question_index integer not null default 0 check (current_question_index >= 0),
  last_activity_at text not null,
  created_at text not null,
  check (status <> 'submitted' or submitted_at is not null)
);

create index if not exists idx_attempts_user_status
  on public.test_attempts (user_id, status, last_activity_at desc);
create index if not exists idx_attempts_user_test
  on public.test_attempts (user_id, test_id, started_at desc);
create index if not exists idx_attempts_deadline
  on public.test_attempts (status, deadline_at);
create unique index if not exists idx_attempts_one_in_progress
  on public.test_attempts (user_id, test_id) where status = 'in_progress';

create table if not exists public.attempt_answers (
  id text primary key,
  attempt_id text not null references public.test_attempts (id) on delete restrict,
  question_id text not null references public.questions (id) on delete restrict,
  source_question_id text not null,
  position integer not null check (position >= 0),
  answer_json jsonb,
  is_marked boolean not null default false,
  is_visited boolean not null default false,
  question_snapshot_json jsonb not null,
  created_at text not null,
  updated_at text not null,
  unique (attempt_id, question_id),
  unique (attempt_id, source_question_id),
  unique (attempt_id, position)
);

create index if not exists idx_answers_attempt on public.attempt_answers (attempt_id, position);

create table if not exists public.attempt_results (
  id text primary key,
  attempt_id text not null unique references public.test_attempts (id) on delete restrict,
  user_id text not null references public.profiles (id) on delete restrict,
  test_id text not null references public.tests (id) on delete restrict,
  test_version_id text not null references public.test_versions (id) on delete restrict,
  total_score double precision not null,
  max_score double precision not null check (max_score >= 0),
  percentage double precision not null,
  correct_count integer not null check (correct_count >= 0),
  incorrect_count integer not null check (incorrect_count >= 0),
  unanswered_count integer not null check (unanswered_count >= 0),
  accuracy double precision not null check (accuracy >= 0 and accuracy <= 100),
  time_taken_seconds integer not null check (time_taken_seconds >= 0),
  section_stats_json jsonb not null,
  topic_stats_json jsonb not null,
  question_results_json jsonb not null,
  created_at text not null
);

create index if not exists idx_results_user on public.attempt_results (user_id, created_at desc);
create index if not exists idx_results_user_test
  on public.attempt_results (user_id, test_id, created_at desc);
create index if not exists idx_results_test on public.attempt_results (test_id, percentage desc);

create table if not exists public.test_imports (
  id text primary key,
  test_id text not null references public.tests (id) on delete restrict,
  test_version_id text not null references public.test_versions (id) on delete restrict,
  imported_by text not null references public.profiles (id) on delete restrict,
  content_hash text not null,
  warnings_json jsonb not null default '[]'::jsonb,
  created_at text not null
);

create index if not exists idx_imports_created on public.test_imports (created_at desc);
create index if not exists idx_imports_test on public.test_imports (test_id, created_at desc);

create table if not exists public.test_deletions (
  user_id text not null references public.profiles (id) on delete restrict,
  test_id text not null references public.tests (id) on delete restrict,
  deleted_at text not null,
  primary key (user_id, test_id)
);

create index if not exists idx_test_deletions_user on public.test_deletions (user_id);

create table if not exists public.user_settings (
  user_id text not null references public.profiles (id) on delete restrict,
  key text not null,
  value_json jsonb not null,
  updated_at text not null,
  primary key (user_id, key)
);

create table if not exists public.daily_quiz_cache (
  quiz_date text not null,
  paper text not null check (paper in ('ASRB Prelims', 'ASRB Mains')),
  test_id text not null references public.tests (id) on delete restrict,
  test_version_id text not null references public.test_versions (id) on delete restrict,
  revision integer not null check (revision >= 1),
  fetched_at text not null,
  primary key (quiz_date, paper)
);

create index if not exists idx_daily_quiz_cache_paper_date
  on public.daily_quiz_cache (paper, quiz_date desc);

-- Keep the historical aggregate view for reporting/backward compatibility.
create or replace view public.user_statistics as
  select
    user_id,
    count(*)::bigint as total_attempts,
    round(avg(percentage)::numeric, 2) as average_percentage,
    max(percentage) as highest_percentage,
    min(percentage) as lowest_percentage,
    round(avg(accuracy)::numeric, 2) as average_accuracy,
    sum(time_taken_seconds)::bigint as total_time_seconds
  from public.attempt_results
  group by user_id;

-- ---------------------------------------------------------------------------
-- Immutability guards (same guarantees as the former SQLite triggers).
-- ---------------------------------------------------------------------------

create or replace function public.app_forbid_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception '% rows are immutable', tg_table_name;
end;
$$;

drop trigger if exists trg_test_versions_no_update on public.test_versions;
create trigger trg_test_versions_no_update
  before update on public.test_versions
  for each row execute function public.app_forbid_mutation();

drop trigger if exists trg_test_versions_no_delete on public.test_versions;
create trigger trg_test_versions_no_delete
  before delete on public.test_versions
  for each row execute function public.app_forbid_mutation();

drop trigger if exists trg_test_sections_no_update on public.test_sections;
create trigger trg_test_sections_no_update
  before update on public.test_sections
  for each row execute function public.app_forbid_mutation();

drop trigger if exists trg_test_sections_no_delete on public.test_sections;
create trigger trg_test_sections_no_delete
  before delete on public.test_sections
  for each row execute function public.app_forbid_mutation();

drop trigger if exists trg_questions_no_update on public.questions;
create trigger trg_questions_no_update
  before update on public.questions
  for each row execute function public.app_forbid_mutation();

drop trigger if exists trg_questions_no_delete on public.questions;
create trigger trg_questions_no_delete
  before delete on public.questions
  for each row execute function public.app_forbid_mutation();

drop trigger if exists trg_results_no_update on public.attempt_results;
create trigger trg_results_no_update
  before update on public.attempt_results
  for each row execute function public.app_forbid_mutation();

drop trigger if exists trg_results_no_delete on public.attempt_results;
create trigger trg_results_no_delete
  before delete on public.attempt_results
  for each row execute function public.app_forbid_mutation();

create or replace function public.app_guard_submitted_attempt()
returns trigger
language plpgsql
as $$
begin
  if old.status = 'submitted' then
    raise exception 'submitted attempts are immutable';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_submitted_attempts_no_update on public.test_attempts;
create trigger trg_submitted_attempts_no_update
  before update on public.test_attempts
  for each row execute function public.app_guard_submitted_attempt();

create or replace function public.app_guard_submitted_answer()
returns trigger
language plpgsql
as $$
declare
  v_status text;
begin
  select status into v_status from public.test_attempts where id = old.attempt_id;
  if v_status = 'submitted' then
    if tg_op = 'DELETE' then
      raise exception 'answers of a submitted attempt cannot be deleted';
    end if;
    raise exception 'answers of a submitted attempt are immutable';
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_submitted_answers_no_update on public.attempt_answers;
create trigger trg_submitted_answers_no_update
  before update on public.attempt_answers
  for each row execute function public.app_guard_submitted_answer();

drop trigger if exists trg_submitted_answers_no_delete on public.attempt_answers;
create trigger trg_submitted_answers_no_delete
  before delete on public.attempt_answers
  for each row execute function public.app_guard_submitted_answer();

-- ---------------------------------------------------------------------------
-- Row-level security.
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.profile_credentials enable row level security;
alter table public.tests enable row level security;
alter table public.test_versions enable row level security;
alter table public.test_sections enable row level security;
alter table public.questions enable row level security;
alter table public.test_attempts enable row level security;
alter table public.attempt_answers enable row level security;
alter table public.attempt_results enable row level security;
alter table public.test_imports enable row level security;
alter table public.test_deletions enable row level security;
alter table public.user_settings enable row level security;
alter table public.daily_quiz_cache enable row level security;

revoke all on table public.profiles from anon, authenticated;
revoke all on table public.profile_credentials from anon, authenticated;
revoke all on table public.tests from anon, authenticated;
revoke all on table public.test_versions from anon, authenticated;
revoke all on table public.test_sections from anon, authenticated;
revoke all on table public.questions from anon, authenticated;
revoke all on table public.test_attempts from anon, authenticated;
revoke all on table public.attempt_answers from anon, authenticated;
revoke all on table public.attempt_results from anon, authenticated;
revoke all on table public.test_imports from anon, authenticated;
revoke all on table public.test_deletions from anon, authenticated;
revoke all on table public.user_settings from anon, authenticated;
revoke all on table public.daily_quiz_cache from anon, authenticated;
revoke all on table public.user_statistics from anon, authenticated;

grant select on table public.profiles to authenticated;
grant select on table public.tests to authenticated;
grant select on table public.test_versions to authenticated;
grant select on table public.test_sections to authenticated;
grant select on table public.questions to authenticated;
grant select on table public.test_attempts to authenticated;
grant select on table public.attempt_answers to authenticated;
grant select on table public.attempt_results to authenticated;
grant select on table public.test_imports to authenticated;
grant select on table public.test_deletions to authenticated;
grant select on table public.user_settings to authenticated;
grant select on table public.daily_quiz_cache to authenticated;
grant select on table public.user_statistics to authenticated;

drop policy if exists "Profiles are readable by their owner" on public.profiles;
create policy "Profiles are readable by their owner"
  on public.profiles for select to authenticated
  using (id = auth.uid()::text);

drop policy if exists "Tests are readable by signed-in users" on public.tests;
create policy "Tests are readable by signed-in users"
  on public.tests for select to authenticated using (true);

drop policy if exists "Test versions are readable by signed-in users" on public.test_versions;
create policy "Test versions are readable by signed-in users"
  on public.test_versions for select to authenticated using (true);

drop policy if exists "Test sections are readable by signed-in users" on public.test_sections;
create policy "Test sections are readable by signed-in users"
  on public.test_sections for select to authenticated using (true);

drop policy if exists "Questions are readable by signed-in users" on public.questions;
create policy "Questions are readable by signed-in users"
  on public.questions for select to authenticated using (true);

drop policy if exists "Imports are readable by signed-in users" on public.test_imports;
create policy "Imports are readable by signed-in users"
  on public.test_imports for select to authenticated using (true);

drop policy if exists "Attempts are readable by their owner" on public.test_attempts;
create policy "Attempts are readable by their owner"
  on public.test_attempts for select to authenticated
  using (user_id = auth.uid()::text);

drop policy if exists "Answers are readable by the attempt owner" on public.attempt_answers;
create policy "Answers are readable by the attempt owner"
  on public.attempt_answers for select to authenticated
  using (exists (
    select 1 from public.test_attempts a
    where a.id = attempt_answers.attempt_id and a.user_id = auth.uid()::text
  ));

drop policy if exists "Results are readable by their owner" on public.attempt_results;
create policy "Results are readable by their owner"
  on public.attempt_results for select to authenticated
  using (user_id = auth.uid()::text);

drop policy if exists "Deletions are readable by their owner" on public.test_deletions;
create policy "Deletions are readable by their owner"
  on public.test_deletions for select to authenticated
  using (user_id = auth.uid()::text);

drop policy if exists "Settings are readable by their owner" on public.user_settings;
create policy "Settings are readable by their owner"
  on public.user_settings for select to authenticated
  using (user_id = auth.uid()::text);

drop policy if exists "Daily quiz cache is readable by signed-in users" on public.daily_quiz_cache;
create policy "Daily quiz cache is readable by signed-in users"
  on public.daily_quiz_cache for select to authenticated using (true);

-- Public directory of active profiles (no email or credential fields).
create or replace view public.profiles_public as
  select
    id,
    username,
    role,
    created_at,
    initials,
    profile_code,
    is_passwordless,
    target_paper
  from public.profiles
  where is_deleted = false;

grant select on table public.profiles_public to anon, authenticated;

-- Legacy profile_backups snapshots are no longer part of the app. Lock them down
-- immediately so the old publishable key can no longer read or write them. Drop the
-- table after the one-time migration script has imported every snapshot.
do $$
begin
  if to_regclass('public.profile_backups') is not null then
    execute 'alter table public.profile_backups enable row level security';
    execute 'revoke all on table public.profile_backups from anon, authenticated';
  end if;
end;
$$;
