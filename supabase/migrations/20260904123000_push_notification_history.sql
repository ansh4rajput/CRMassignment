create table if not exists public.push_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_type text not null check (recipient_type in ('staff', 'client', 'writer')),
  recipient_id uuid not null,
  title text not null,
  body text not null,
  url text not null,
  category text not null check (
    category in ('client_message', 'writer_message', 'admin_message', 'assignment', 'file', 'test')
  ),
  created_at timestamptz not null default now()
);

create index if not exists push_notifications_recipient_created_idx
  on public.push_notifications (recipient_type, recipient_id, created_at desc);

alter table public.push_notifications enable row level security;

comment on table public.push_notifications is
  'Server-managed push notification history for each CRM recipient.';
