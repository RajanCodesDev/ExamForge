-- Exam library types as selectable target papers and Daily Quiz paper names.
--
-- Any exam library section (for example "NET English" or an admin-created "NET")
-- can be selected by a student during onboarding or in Settings. The same paper
-- name is accepted by the Daily Quiz upload endpoint (paper: "NET") and becomes
-- its own Daily Quiz section.

alter table public.profiles
  drop constraint if exists profiles_target_paper_check;
alter table public.profiles
  drop constraint if exists profiles_target_paper_valid;
alter table public.profiles
  add constraint profiles_target_paper_valid
  check (
    target_paper is null
    or (
      char_length(btrim(target_paper)) between 2 and 80
      and target_paper !~ '[[:cntrl:]]'
    )
  );

create or replace function public.app_user_update_target_paper(
  p_user_id text,
  p_target_paper text,
  p_updated_at text
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_paper text;
  v_count integer;
begin
  if p_target_paper is not null then
    v_paper := regexp_replace(btrim(p_target_paper), '[[:space:]]+', ' ', 'g');
    if char_length(v_paper) < 2 or char_length(v_paper) > 80 then
      raise exception 'paper must be between 2 and 80 characters';
    end if;
    if v_paper ~ '[[:cntrl:]]' then
      raise exception 'paper contains invalid characters';
    end if;
  end if;

  update public.profiles
     set target_paper = v_paper, updated_at = p_updated_at
   where id = p_user_id and is_deleted = false;
  get diagnostics v_count = row_count;
  if v_count = 0 then raise exception 'account missing'; end if;
  return v_count;
end;
$$;

-- Keep exam library names compatible with target papers and Daily Quiz papers.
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
  v_title text := regexp_replace(btrim(coalesce(p_title, '')), '[[:space:]]+', ' ', 'g');
  v_id text;
  v_sort integer;
  v_section public.exam_sections%rowtype;
begin
  if not public.app_admin_actor_is_admin(p_actor_id) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;
  if char_length(v_title) < 2 or char_length(v_title) > 80 then
    raise exception 'Exam library name must be between 2 and 80 characters';
  end if;
  if v_title ~ '[[:cntrl:]]' then
    raise exception 'Exam library name contains invalid characters';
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

grant execute on function public.app_user_update_target_paper(text, text, text) to anon, authenticated;
grant execute on function public.app_admin_create_exam_section(text, text, text, integer) to anon, authenticated;
