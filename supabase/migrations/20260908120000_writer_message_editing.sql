alter table public.assignment_writer_messages
  add column if not exists edited_at timestamptz;

comment on column public.assignment_writer_messages.edited_at is
  'Timestamp of the latest sender-authorized body edit. Attachments and original send time are preserved.';
