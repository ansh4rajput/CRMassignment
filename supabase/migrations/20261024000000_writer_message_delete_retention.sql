begin;

alter table public.assignment_writer_messages
  add column if not exists purge_after timestamptz;

update public.assignment_writer_messages
set purge_after = deleted_at + interval '24 hours'
where sender_type = 'writer'
  and deleted_by_type = 'writer'
  and deleted_at is not null
  and purge_after is null;

alter table public.assignment_writer_messages
  drop constraint if exists assignment_writer_messages_content_check;

alter table public.assignment_writer_messages
  add constraint assignment_writer_messages_content_check
  check (
    deleted_at is not null
    or nullif(btrim(body), '') is not null
    or file_id is not null
  );

create index if not exists assignment_writer_messages_purge_after_idx
  on public.assignment_writer_messages (purge_after)
  where purge_after is not null;

comment on column public.assignment_writer_messages.purge_after is
  'When a writer-deleted private message becomes eligible for permanent removal.';

commit;
