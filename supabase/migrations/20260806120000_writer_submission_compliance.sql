alter table public.files
  add column if not exists prompt_checked boolean,
  add column if not exists ai_content_removed boolean,
  add column if not exists justification text,
  add column if not exists related_submission_id uuid references public.files(id) on delete cascade;

create index if not exists files_related_submission_idx
  on public.files (related_submission_id)
  where related_submission_id is not null;

comment on column public.files.prompt_checked is
  'Writer confirmation that this submission was checked against the assignment prompt.';

comment on column public.files.ai_content_removed is
  'Writer confirmation that AI-generated content was checked for and removed from this submission.';

comment on column public.files.justification is
  'Writer-provided short justification accompanying this submission.';

comment on column public.files.related_submission_id is
  'Set on a marks-screenshot file row to link it back to the writer submission it documents.';
