alter table public.messages
  add column if not exists reply_to_message_id uuid references public.messages(id) on delete set null,
  add column if not exists deleted_at timestamptz,
  add column if not exists deleted_by_type text;

alter table public.assignment_writer_messages
  add column if not exists reply_to_message_id uuid references public.assignment_writer_messages(id) on delete set null,
  add column if not exists deleted_at timestamptz,
  add column if not exists deleted_by_type text;

create index if not exists messages_reply_to_message_idx
  on public.messages (reply_to_message_id)
  where reply_to_message_id is not null;

create index if not exists writer_messages_reply_to_message_idx
  on public.assignment_writer_messages (reply_to_message_id)
  where reply_to_message_id is not null;

comment on column public.messages.deleted_at is
  'Soft deletion timestamp. Deleted messages remain in conversation order for every participant.';
comment on column public.assignment_writer_messages.deleted_at is
  'Soft deletion timestamp. Deleted messages remain in conversation order for every participant.';
