begin;

create table if not exists public.assignment_writer_messages (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  writer_id uuid not null references public.writers(id) on delete cascade,
  sender_type text not null check (sender_type in ('staff', 'writer')),
  sender_id uuid,
  sender_name text not null,
  body text,
  file_id uuid references public.files(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint assignment_writer_messages_content_check
    check (nullif(btrim(body), '') is not null or file_id is not null)
);

create index if not exists assignment_writer_messages_assignment_created_idx
  on public.assignment_writer_messages (assignment_id, created_at);

create index if not exists assignment_writer_messages_writer_assignment_idx
  on public.assignment_writer_messages (writer_id, assignment_id, created_at);

alter table public.assignment_writer_messages enable row level security;

comment on table public.assignment_writer_messages is
  'Private assignment conversation between staff and the assigned writer. Never exposed to clients.';

commit;
