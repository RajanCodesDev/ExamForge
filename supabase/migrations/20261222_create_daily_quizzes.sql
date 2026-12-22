-- Daily Quiz published papers.
-- One row per local calendar date and ASRB paper. The Edge Function writes with the
-- service-role key; clients only read rows where published = true.

create table if not exists public.daily_quizzes (
  quiz_date date not null,
  paper text not null check (paper in ('ASRB Prelims', 'ASRB Mains')),
  revision integer not null default 1 check (revision >= 1),
  content_hash text not null check (length(content_hash) = 64),
  payload jsonb not null,
  published boolean not null default true,
  uploaded_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (quiz_date, paper)
);

comment on table public.daily_quizzes is
  'Externally generated ASRB Daily Quiz papers (15 GK + 15 English MCQs).';

create index if not exists idx_daily_quizzes_published_date
  on public.daily_quizzes (published, quiz_date desc);

alter table public.daily_quizzes enable row level security;

revoke all on table public.daily_quizzes from anon, authenticated;
grant select on table public.daily_quizzes to anon, authenticated;
grant usage on schema public to service_role;
grant select, insert, update on table public.daily_quizzes to service_role;

drop policy if exists "Published daily quizzes are publicly readable" on public.daily_quizzes;
create policy "Published daily quizzes are publicly readable"
  on public.daily_quizzes
  for select
  to anon, authenticated
  using (published = true);

-- Writes are intentionally restricted to the service_role key used by the
-- upload-daily-quiz Edge Function. Do not add anon/authenticated write policies.
