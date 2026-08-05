alter table public.files
  add column if not exists submission_type text,
  -- add column if not exists submission_type text,
  add column if not exists reported_word_count integer,
  add column if not exists verified_word_count integer,
  add column if not exists counts_toward_completed_total boolean not null default false,
  add column if not exists word_count_verified_at timestamptz,
  add column if not exists word_count_verified_by uuid references public.staff_users(id) on delete set null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'files_submission_type_check'
      and conrelid = 'public.files'::regclass
  ) then
    alter table public.files
      add constraint files_submission_type_check
      check (submission_type is null or submission_type in ('draft', 'revision', 'final'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'files_reported_word_count_positive'
      and conrelid = 'public.files'::regclass
  ) then
    alter table public.files
      add constraint files_reported_word_count_positive
      check (reported_word_count is null or reported_word_count > 0);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'files_verified_word_count_positive'
      and conrelid = 'public.files'::regclass
  ) then
    alter table public.files
      add constraint files_verified_word_count_positive
      check (verified_word_count is null or verified_word_count > 0);
  end if;
end
$$;

create index if not exists files_writer_verified_month_idx
  on public.files (uploaded_by_writer_id, word_count_verified_at desc)
  where counts_toward_completed_total = true;

comment on column public.assignments.word_count is
  'Optional estimated/target words assigned by staff. It is not an official completed total.';

comment on column public.files.reported_word_count is
  'Word count reported by the writer for this individual submission.';

comment on column public.files.verified_word_count is
  'Word count reviewed by staff for this individual submission.';

comment on column public.files.counts_toward_completed_total is
  'Only verified submissions with this flag contribute to official completed-word totals.';
