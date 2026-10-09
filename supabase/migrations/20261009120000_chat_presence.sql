create table if not exists public.crm_presence (
  participant_type text not null
    check (participant_type in ('staff', 'client', 'writer')),
  participant_id uuid not null,
  display_name text not null,
  last_active_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (participant_type, participant_id)
);

create index if not exists crm_presence_last_active_idx
  on public.crm_presence (participant_type, last_active_at desc);

create table if not exists public.chat_typing (
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  conversation_type text not null
    check (conversation_type in ('client', 'writer')),
  participant_type text not null
    check (participant_type in ('staff', 'client', 'writer')),
  participant_id uuid not null,
  typing_until timestamptz not null,
  updated_at timestamptz not null default now(),
  primary key (assignment_id, conversation_type, participant_type, participant_id)
);

create index if not exists chat_typing_active_idx
  on public.chat_typing (assignment_id, conversation_type, typing_until desc);

alter table public.crm_presence enable row level security;
alter table public.chat_typing enable row level security;

comment on table public.crm_presence is
  'Server-managed last-active heartbeat for CRM staff, clients, and writers.';

comment on table public.chat_typing is
  'Short-lived, server-managed typing state scoped to an assignment conversation.';
