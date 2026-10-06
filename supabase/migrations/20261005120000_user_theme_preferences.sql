create table if not exists public.theme_preferences (
  id uuid primary key default gen_random_uuid(),
  recipient_type text not null check (recipient_type in ('staff', 'client', 'writer', 'partner')),
  recipient_id uuid not null,
  theme_mode text not null default 'normal' check (
    theme_mode in ('normal', 'dark', 'soft-purple', 'deep-purple', 'custom')
  ),
  custom_theme jsonb not null default '{
    "background": "#f8fafc",
    "card": "#ffffff",
    "foreground": "#172033",
    "primary": "#2563eb",
    "sidebar": "#eef2ff"
  }'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (recipient_type, recipient_id)
);

create index if not exists theme_preferences_recipient_idx
  on public.theme_preferences (recipient_type, recipient_id);

alter table public.theme_preferences enable row level security;

comment on table public.theme_preferences is
  'Server-managed, per-account appearance preferences for every CRM portal role.';

