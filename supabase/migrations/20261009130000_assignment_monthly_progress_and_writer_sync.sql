begin;

create table if not exists public.assignment_monthly_progress (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null
    references public.assignments(id)
    on update cascade
    on delete cascade,
  writer_id uuid not null
    references public.writers(id)
    on update cascade
    on delete restrict,
  progress_month date not null,
  section_title text not null,
  words_completed integer not null default 0,
  status text not null default 'ongoing',
  notes text,
  created_by_staff_id uuid
    references public.staff_users(id)
    on update cascade
    on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint assignment_monthly_progress_month_start_check
    check (extract(day from progress_month) = 1),
  constraint assignment_monthly_progress_title_check
    check (char_length(btrim(section_title)) between 1 and 200),
  constraint assignment_monthly_progress_words_check
    check (words_completed >= 0),
  constraint assignment_monthly_progress_status_check
    check (status in ('planned', 'ongoing', 'completed', 'delayed'))
);

create index if not exists assignment_monthly_progress_assignment_month_idx
  on public.assignment_monthly_progress (assignment_id, progress_month desc, created_at desc);

create index if not exists assignment_monthly_progress_writer_month_idx
  on public.assignment_monthly_progress (writer_id, progress_month desc);

alter table public.assignment_monthly_progress enable row level security;

comment on table public.assignment_monthly_progress is
  'Admin-maintained month-by-month assignment progress, permanently attributed to the Writer who completed the work.';

comment on column public.assignment_monthly_progress.words_completed is
  'Words completed in this progress entry. This does not overwrite the assignment target or the separately editable Writer contribution.';

/*
 * Repair assignments that were changed through an older non-transactional
 * quick-assignment path. Close stale active rows first, then create the
 * missing active row for the Writer currently stored on the assignment.
 */
update public.writer_assignment_history history
set
  ended_at = greatest(
    history.assigned_at,
    coalesce(
      (
        select max(handoff.created_at)
        from public.writer_handoffs handoff
        where handoff.assignment_id = assignment.id
          and handoff.to_writer_id = assignment.assigned_writer_id
      ),
      assignment.updated_at,
      now()
    )
  ),
  end_reason = case
    when assignment.assigned_writer_id is null then 'removed'
    else 'reassigned'
  end
from public.assignments assignment
where history.assignment_id = assignment.id
  and history.ended_at is null
  and history.writer_id is distinct from assignment.assigned_writer_id;

insert into public.writer_assignment_history (
  assignment_id,
  writer_id,
  word_count,
  assessment_type,
  assigned_at
)
select
  assignment.id,
  assignment.assigned_writer_id,
  assignment.word_count,
  coalesce(assignment.assessment_type, 'other'),
  coalesce(
    (
      select max(handoff.created_at)
      from public.writer_handoffs handoff
      where handoff.assignment_id = assignment.id
        and handoff.to_writer_id = assignment.assigned_writer_id
    ),
    assignment.updated_at,
    now()
  )
from public.assignments assignment
where assignment.assigned_writer_id is not null
  and not exists (
    select 1
    from public.writer_assignment_history history
    where history.assignment_id = assignment.id
      and history.writer_id = assignment.assigned_writer_id
      and history.ended_at is null
  );

/*
 * Atomically change the Writer used by the quick-assignment and remove
 * actions. Assignment ownership and Writer history can no longer diverge.
 */
create or replace function public.set_assignment_writer(
  p_assignment_id uuid,
  p_writer_id uuid,
  p_staff_id uuid
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_assignment public.assignments%rowtype;
  v_writer public.writers%rowtype;
  v_result text;
  v_now timestamptz := now();
begin
  select *
  into v_assignment
  from public.assignments
  where id = p_assignment_id
  for update;

  if not found then
    raise exception 'Assignment not found';
  end if;

  if p_writer_id is not null then
    select *
    into v_writer
    from public.writers
    where id = p_writer_id
      and status = 'active';

    if not found then
      raise exception 'Select an active Writer';
    end if;
  end if;

  if v_assignment.assigned_writer_id is not distinct from p_writer_id then
    if p_writer_id is not null then
      update public.assignments
      set assigned_staff = v_writer.name
      where id = p_assignment_id;
    end if;

    return 'unchanged';
  end if;

  update public.writer_assignment_history
  set
    ended_at = v_now,
    end_reason = case when p_writer_id is null then 'removed' else 'reassigned' end
  where assignment_id = p_assignment_id
    and ended_at is null;

  if p_writer_id is null then
    update public.assignments
    set
      assigned_writer_id = null,
      assigned_staff = null
    where id = p_assignment_id;

    v_result := 'removed';
  else
    update public.assignments
    set
      assigned_writer_id = p_writer_id,
      assigned_staff = v_writer.name
    where id = p_assignment_id;

    insert into public.writer_assignment_history (
      assignment_id,
      writer_id,
      word_count,
      assessment_type,
      assigned_at,
      assigned_by_staff_id
    )
    values (
      p_assignment_id,
      p_writer_id,
      v_assignment.word_count,
      coalesce(v_assignment.assessment_type, 'other'),
      v_now,
      p_staff_id
    );

    v_result := case
      when v_assignment.assigned_writer_id is null then 'assigned'
      else 'reassigned'
    end;
  end if;

  update public.writer_file_access
  set revoked_at = v_now
  where assignment_id = p_assignment_id
    and revoked_at is null;

  return v_result;
end;
$$;

revoke all on function public.set_assignment_writer(uuid, uuid, uuid) from public;
revoke all on function public.set_assignment_writer(uuid, uuid, uuid) from anon;
revoke all on function public.set_assignment_writer(uuid, uuid, uuid) from authenticated;
grant execute on function public.set_assignment_writer(uuid, uuid, uuid) to service_role;

commit;
