alter table public.assignments
  add column if not exists client_chat_visible_to_writer boolean not null default true;

comment on column public.assignments.client_chat_visible_to_writer is
  'Master switch: when false, the writer cannot see any client-chat messages for this assignment, regardless of individual message visible_to_writer flags.';
  