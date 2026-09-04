alter table public.assignments
  add column if not exists word_count integer;

alter table public.assignments
  add column if not exists assessment_type text not null default 'other';

alter table public.assignments
  add column if not exists word_count_updated_at timestamptz;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'assignments_word_count_positive'
      and conrelid = 'public.assignments'::regclass
  ) then
    alter table public.assignments
      add constraint assignments_word_count_positive
      check (word_count is null or word_count > 0);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'assignments_assessment_type_check'
      and conrelid = 'public.assignments'::regclass
  ) then
    alter table public.assignments
      add constraint assignments_assessment_type_check
      check (assessment_type in ('dissertation', 'ppt', 'poster', 'other'));
  end if;
end
$$;

create table if not exists public.writer_assignment_history (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  writer_id uuid not null references public.writers(id) on delete cascade,
  word_count integer,
  assessment_type text not null default 'other',
  assigned_at timestamptz not null default now(),
  ended_at timestamptz,
  end_reason text,
  assigned_by_staff_id uuid references public.staff_users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint writer_assignment_history_word_count_positive
    check (word_count is null or word_count > 0),
  constraint writer_assignment_history_assessment_type_check
    check (assessment_type in ('dissertation', 'ppt', 'poster', 'other')),
  constraint writer_assignment_history_end_reason_check
    check (end_reason is null or end_reason in ('removed', 'reassigned'))
);

create unique index if not exists writer_assignment_history_one_active_idx
  on public.writer_assignment_history (assignment_id)
  where ended_at is null;

create index if not exists writer_assignment_history_writer_month_idx
  on public.writer_assignment_history (writer_id, assigned_at desc);

create index if not exists writer_assignment_history_month_idx
  on public.writer_assignment_history (assigned_at desc);

insert into public.writer_assignment_history (
  assignment_id,
  writer_id,
  word_count,
  assessment_type,
  assigned_at
)
select
  a.id,
  a.assigned_writer_id,
  a.word_count,
  a.assessment_type,
  a.created_at
from public.assignments a
where a.assigned_writer_id is not null
  and not exists (
    select 1
    from public.writer_assignment_history h
    where h.assignment_id = a.id
      and h.ended_at is null
  );

alter table public.writer_assignment_history enable row level security;

comment on table public.writer_assignment_history is
  'Audit history for writer allocation, monthly word-count reporting, and reassignment tracking.';
