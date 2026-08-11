alter table public.messages
  add column if not exists writer_seen_at timestamptz;

comment on column public.messages.writer_seen_at is
  'Timestamp when the currently assigned writer viewed this staff/client message in their read-only Client Requirements feed. Separate from read_at, which tracks the staff/client 2-party read receipt.';
