create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  recipient_type text not null check (recipient_type in ('staff', 'client', 'writer')),
  recipient_id uuid not null,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists push_subscriptions_recipient_idx
  on public.push_subscriptions (recipient_type, recipient_id);

alter table public.push_subscriptions enable row level security;

comment on table public.push_subscriptions is
  'Server-managed browser push subscriptions for staff, client, and writer portals.';
