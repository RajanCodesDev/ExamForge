-- Admin deletion of an exam library category.
-- Removes the section, its catalog entries, clears matching personal test exam labels,
-- and resets students whose target paper was the deleted category so they can choose
-- another exam type during onboarding.

create or replace function public.app_admin_delete_exam_section(
  p_actor_id text,
  p_exam_section_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_section public.exam_sections%rowtype;
  v_now text := now()::text;
  v_removed_entries integer := 0;
  v_cleared_targets integer := 0;
  v_cleared_tests integer := 0;
begin
  if not public.app_admin_actor_is_admin(p_actor_id) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  select * into v_section
  from public.exam_sections
  where id = p_exam_section_id
  for update;

  if not found then
    raise exception 'Exam library not found';
  end if;

  delete from public.catalog_entries
  where exam_section_id = p_exam_section_id;
  get diagnostics v_removed_entries = row_count;

  update public.profiles
  set target_paper = null,
      updated_at = v_now
  where is_deleted = false
    and (target_paper = v_section.title or target_paper = v_section.id);
  get diagnostics v_cleared_targets = row_count;

  update public.tests
  set exam = null,
      updated_at = v_now
  where exam = v_section.title or exam = v_section.id;
  get diagnostics v_cleared_tests = row_count;

  delete from public.exam_sections
  where id = p_exam_section_id;

  insert into public.admin_audit_log
    (actor_profile_id, action, metadata)
  values
    (p_actor_id, 'delete_exam_section', jsonb_build_object(
      'examSectionId', v_section.id,
      'title', v_section.title,
      'removedCatalogEntries', v_removed_entries,
      'clearedTargets', v_cleared_targets,
      'clearedTests', v_cleared_tests
    ));

  return jsonb_build_object(
    'deleted', true,
    'examSectionId', v_section.id,
    'title', v_section.title,
    'removedCatalogEntries', v_removed_entries,
    'clearedTargets', v_cleared_targets,
    'clearedTests', v_cleared_tests
  );
end;
$$;

revoke all on function public.app_admin_delete_exam_section(text, text) from public;
grant execute on function public.app_admin_delete_exam_section(text, text) to anon, authenticated;
