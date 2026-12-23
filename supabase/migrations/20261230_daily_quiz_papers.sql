-- Daily Quiz: allow any paper name and expose the published archive list.
-- A paper name such as "ASRB Prelims" automatically becomes the "ASRB Prelims"
-- section in the Daily Quiz UI; new paper names get their own sections automatically.

alter table public.daily_quizzes
  drop constraint if exists daily_quizzes_paper_check;
alter table public.daily_quizzes
  drop constraint if exists daily_quizzes_paper_valid;
alter table public.daily_quizzes
  add constraint daily_quizzes_paper_valid
  check (char_length(btrim(paper)) between 2 and 80);

alter table public.daily_quiz_cache
  drop constraint if exists daily_quiz_cache_paper_check;
alter table public.daily_quiz_cache
  drop constraint if exists daily_quiz_cache_paper_valid;
alter table public.daily_quiz_cache
  add constraint daily_quiz_cache_paper_valid
  check (char_length(btrim(paper)) between 2 and 80);

create index if not exists idx_daily_quizzes_paper_date
  on public.daily_quizzes (paper, quiz_date desc)
  where published = true;

create or replace function public.app_daily_quiz_list(
  p_paper text default null,
  p_limit integer default 120
)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'date', q.quiz_date::text,
        'paper', q.paper,
        'title', coalesce(
          nullif(btrim(q.payload->>'title'), ''),
          q.paper || ' Daily Quiz - ' || q.quiz_date
        ),
        'revision', q.revision,
        'uploadedAt', q.uploaded_at,
        'testId', c.test_id
      )
      order by q.quiz_date desc, q.paper asc
    ),
    '[]'::jsonb
  )
  from (
    select d.quiz_date, d.paper, d.payload, d.revision, d.uploaded_at
    from public.daily_quizzes d
    where d.published = true
      and (p_paper is null or lower(d.paper) = lower(btrim(p_paper)))
    order by d.quiz_date desc, d.paper asc
    limit greatest(1, least(coalesce(p_limit, 120), 500))
  ) q
  left join public.daily_quiz_cache c
    on c.quiz_date = q.quiz_date::text
   and c.paper = q.paper;
$$;

revoke all on function public.app_daily_quiz_list(text, integer) from public;
grant execute on function public.app_daily_quiz_list(text, integer) to anon, authenticated;
