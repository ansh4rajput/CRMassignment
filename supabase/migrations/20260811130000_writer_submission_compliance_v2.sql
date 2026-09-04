alter table public.files
  add column if not exists properties_removed boolean,
  add column if not exists figures_sourced boolean;

comment on column public.files.properties_removed is
  'Writer self-certification: document properties/metadata removed from this file before upload.';
comment on column public.files.figures_sourced is
  'Writer self-certification: all figures used in this file have sources cited (or none were used).';
