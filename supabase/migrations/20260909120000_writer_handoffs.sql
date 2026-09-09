begin;

create table if not exists public.writer_handoffs (
  id uuid primary key default gen_random_uuid(),

  assignment_id uuid not null
    references public.assignments(id)
    on update cascade
    on delete cascade,

  from_writer_id uuid not null
    references public.writers(id)
    on update cascade
    on delete restrict,

  to_writer_id uuid not null
    references public.writers(id)
    on update cascade
    on delete restrict,

  handoff_note text,

  completed_work jsonb not null default '[]'::jsonb,
  assigned_work jsonb not null default '[]'::jsonb,

  share_previous_chat boolean not null default true,
  share_previous_files boolean not null default true,

  created_by_staff_id uuid
    references public.staff_users(id)
    on update cascade
    on delete set null,

  created_at timestamptz not null default now(),

  constraint writer_handoffs_different_writers_check
    check (from_writer_id <> to_writer_id),

  constraint writer_handoffs_completed_work_array_check
    check (jsonb_typeof(completed_work) = 'array'),

  constraint writer_handoffs_assigned_work_array_check
    check (jsonb_typeof(assigned_work) = 'array'),

  constraint writer_handoffs_files_require_chat_check
    check (
      share_previous_files = false
      or share_previous_chat = true
    )
);

create index if not exists writer_handoffs_assignment_created_idx
  on public.writer_handoffs (
    assignment_id,
    created_at desc
  );

create index if not exists writer_handoffs_to_writer_assignment_idx
  on public.writer_handoffs (
    to_writer_id,
    assignment_id,
    created_at desc
  );

create index if not exists writer_handoffs_from_writer_assignment_idx
  on public.writer_handoffs (
    from_writer_id,
    assignment_id,
    created_at desc
  );

alter table public.writer_handoffs enable row level security;

comment on table public.writer_handoffs is
  'Writer reassignment handoff records. Stores completed work, new work, handoff notes and previous-chat/file sharing permissions.';


/*
 * Atomically reassign a Writer.
 *
 * This prevents a partial state such as:
 *
 * assignment -> new Writer
 * but history/handoff/file access -> old Writer
 */
create or replace function public.reassign_writer_with_handoff(
  p_assignment_id uuid,
  p_from_writer_id uuid,
  p_to_writer_id uuid,
  p_staff_id uuid,

  p_priority text,
  p_word_count integer,
  p_assessment_type text,

  p_file_ids uuid[],

  p_handoff_note text,
  p_completed_work jsonb,
  p_assigned_work jsonb,

  p_share_previous_chat boolean,
  p_share_previous_files boolean
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_assignment public.assignments%rowtype;
  v_to_writer public.writers%rowtype;
  v_handoff_id uuid;
  v_now timestamptz := now();
begin
  /*
   * Lock the assignment so two administrators cannot reassign
   * the same assignment at exactly the same time.
   */
  select *
  into v_assignment
  from public.assignments
  where id = p_assignment_id
  for update;

  if not found then
    raise exception 'Assignment not found';
  end if;

  if v_assignment.assigned_writer_id is null then
    raise exception 'This assignment does not currently have a Writer';
  end if;

  if v_assignment.assigned_writer_id <> p_from_writer_id then
    raise exception 'The assigned Writer changed. Refresh and try again.';
  end if;

  if p_from_writer_id = p_to_writer_id then
    raise exception 'Select a different Writer';
  end if;

  select *
  into v_to_writer
  from public.writers
  where id = p_to_writer_id
    and status = 'active';

  if not found then
    raise exception 'Select an active Writer';
  end if;

  if p_priority not in ('low', 'normal', 'high', 'urgent') then
    raise exception 'Invalid assignment priority';
  end if;

  if p_assessment_type not in ('dissertation', 'ppt', 'poster', 'other') then
    raise exception 'Invalid assessment type';
  end if;

  if p_word_count is not null and p_word_count <= 0 then
    raise exception 'Word count must be positive';
  end if;

  if jsonb_typeof(coalesce(p_completed_work, '[]'::jsonb)) <> 'array' then
    raise exception 'Completed work must be an array';
  end if;

  if jsonb_typeof(coalesce(p_assigned_work, '[]'::jsonb)) <> 'array' then
    raise exception 'Assigned work must be an array';
  end if;

  if p_share_previous_files and not p_share_previous_chat then
    raise exception 'Previous files require previous conversation access';
  end if;

  /*
   * Every selected document must actually belong to this assignment.
   */
  if exists (
    select 1
    from unnest(
      coalesce(
        p_file_ids,
        array[]::uuid[]
      )
    ) as selected(file_id)
    where not exists (
      select 1
      from public.files f
      where f.id = selected.file_id
        and f.assignment_id = p_assignment_id
    )
  ) then
    raise exception 'One or more selected files do not belong to this assignment';
  end if;

  /*
   * Close the previous active Writer history row.
   */
  update public.writer_assignment_history
  set
    ended_at = v_now,
    end_reason = 'reassigned'
  where assignment_id = p_assignment_id
    and writer_id = p_from_writer_id
    and ended_at is null;

  /*
   * Defensive fallback for assignments created before writer history
   * existed or where history became inconsistent.
   */
  if not found then
    insert into public.writer_assignment_history (
      assignment_id,
      writer_id,
      word_count,
      assessment_type,
      assigned_at,
      ended_at,
      end_reason,
      assigned_by_staff_id
    )
    values (
      p_assignment_id,
      p_from_writer_id,
      v_assignment.word_count,
      coalesce(v_assignment.assessment_type, 'other'),
      coalesce(v_assignment.created_at, v_now),
      v_now,
      'reassigned',
      p_staff_id
    );
  end if;

  /*
   * Start the new Writer's assignment-history row.
   */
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
    p_to_writer_id,
    p_word_count,
    p_assessment_type,
    v_now,
    p_staff_id
  );

  /*
   * Update the active Writer on the assignment.
   */
  update public.assignments
  set
    assigned_writer_id = p_to_writer_id,
    assigned_staff = v_to_writer.name,
    priority = p_priority,
    word_count = p_word_count,
    assessment_type = p_assessment_type,
    word_count_updated_at =
      case
        when p_word_count is null then null
        else v_now
      end
  where id = p_assignment_id;

  /*
   * Previous normal working-document permissions are revoked.
   * Historical chat attachments are handled separately through
   * writer_handoffs.share_previous_files.
   */
  update public.writer_file_access
  set revoked_at = v_now
  where assignment_id = p_assignment_id
    and revoked_at is null;

  /*
   * Give selected working documents to the new Writer.
   */
  insert into public.writer_file_access (
    assignment_id,
    file_id,
    writer_id,
    assigned_by_staff_id
  )
  select distinct
    p_assignment_id,
    selected.file_id,
    p_to_writer_id,
    p_staff_id
  from unnest(
    coalesce(
      p_file_ids,
      array[]::uuid[]
    )
  ) as selected(file_id);

  /*
   * Save the handoff itself.
   */
  insert into public.writer_handoffs (
    assignment_id,
    from_writer_id,
    to_writer_id,
    handoff_note,
    completed_work,
    assigned_work,
    share_previous_chat,
    share_previous_files,
    created_by_staff_id
  )
  values (
    p_assignment_id,
    p_from_writer_id,
    p_to_writer_id,
    nullif(btrim(coalesce(p_handoff_note, '')), ''),
    coalesce(p_completed_work, '[]'::jsonb),
    coalesce(p_assigned_work, '[]'::jsonb),
    p_share_previous_chat,
    p_share_previous_files,
    p_staff_id
  )
  returning id into v_handoff_id;

  return v_handoff_id;
end;
$$;

revoke all on function public.reassign_writer_with_handoff(
  uuid,
  uuid,
  uuid,
  uuid,
  text,
  integer,
  text,
  uuid[],
  text,
  jsonb,
  jsonb,
  boolean,
  boolean
) from public;

revoke all on function public.reassign_writer_with_handoff(
  uuid,
  uuid,
  uuid,
  uuid,
  text,
  integer,
  text,
  uuid[],
  text,
  jsonb,
  jsonb,
  boolean,
  boolean
) from anon;

revoke all on function public.reassign_writer_with_handoff(
  uuid,
  uuid,
  uuid,
  uuid,
  text,
  integer,
  text,
  uuid[],
  text,
  jsonb,
  jsonb,
  boolean,
  boolean
) from authenticated;

grant execute on function public.reassign_writer_with_handoff(
  uuid,
  uuid,
  uuid,
  uuid,
  text,
  integer,
  text,
  uuid[],
  text,
  jsonb,
  jsonb,
  boolean,
  boolean
) to service_role;

commit;