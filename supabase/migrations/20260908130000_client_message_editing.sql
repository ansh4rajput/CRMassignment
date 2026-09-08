alter table public.messages
  add column if not exists edited_at timestamptz;

comment on column public.messages.edited_at is
  'Timestamp of the latest sender-authorized body edit. The original send time is preserved.';
