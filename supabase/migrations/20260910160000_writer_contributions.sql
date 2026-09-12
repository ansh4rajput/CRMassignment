alter table public.writer_assignment_history
  add column if not exists contributed_word_count integer;

alter table public.writer_assignment_history
  add column if not exists contribution_note text;

alter table public.writer_assignment_history
  add column if not exists contribution_updated_at timestamptz;

alter table public.writer_assignment_history
  add column if not exists contribution_updated_by_staff_id uuid
    references public.staff_users(id)
    on delete set null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'writer_assignment_history_contributed_word_count_non_negative'
      and conrelid = 'public.writer_assignment_history'::regclass
  ) then
    alter table public.writer_assignment_history
      add constraint writer_assignment_history_contributed_word_count_non_negative
      check (
        contributed_word_count is null
        or contributed_word_count >= 0
      );
  end if;
end
$$;

comment on column public.writer_assignment_history.contributed_word_count is
  'Optional actual word contribution completed by this Writer during this assignment stint. This is intentionally separate from the allocated/estimated word_count.';

comment on column public.writer_assignment_history.contribution_note is
  'Optional Admin-maintained note describing what this Writer actually completed during this assignment stint.';

comment on column public.writer_assignment_history.contribution_updated_at is
  'Timestamp of the latest Admin update to contribution details.';

comment on column public.writer_assignment_history.contribution_updated_by_staff_id is
  'Staff user who most recently updated the contribution details.';
