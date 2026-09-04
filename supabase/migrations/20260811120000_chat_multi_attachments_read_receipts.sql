-- Multi-attachment support for chat messages
create table if not exists public.message_files (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  file_id uuid not null references public.files(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists message_files_message_idx on public.message_files (message_id);
create index if not exists message_files_file_idx on public.message_files (file_id);

create table if not exists public.writer_message_files (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.assignment_writer_messages(id) on delete cascade,
  file_id uuid not null references public.files(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists writer_message_files_message_idx on public.writer_message_files (message_id);
create index if not exists writer_message_files_file_idx on public.writer_message_files (file_id);

comment on table public.message_files is
  'Additional attachments for a staff<->client message, beyond the legacy singular messages.file_id column. A message''s full attachment set is the union of both.';
comment on table public.writer_message_files is
  'Additional attachments for a staff<->writer message, beyond the legacy singular assignment_writer_messages.file_id column.';

-- Read receipts: sent (row exists) -> delivered (recipient's client fetched it) -> read (recipient scrolled it into view)
alter table public.messages
  add column if not exists delivered_at timestamptz,
  add column if not exists read_at timestamptz;

alter table public.assignment_writer_messages
  add column if not exists delivered_at timestamptz,
  add column if not exists read_at timestamptz;

comment on column public.messages.delivered_at is
  'Set the first time the recipient''s portal fetches this message from the server.';
comment on column public.messages.read_at is
  'Set when the recipient actually scrolls this message into view in the chat UI.';
comment on column public.assignment_writer_messages.delivered_at is
  'Set the first time the recipient''s portal fetches this message from the server.';
comment on column public.assignment_writer_messages.read_at is
  'Set when the recipient actually scrolls this message into view in the chat UI.';
