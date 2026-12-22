-- A private delivery is intentionally NOT a row in files or message_files.
-- The regular shared-files endpoints cannot issue URLs for these objects.
begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('secure-chat-deliveries', 'secure-chat-deliveries', false, 20971520,
        array['application/pdf', 'image/jpeg'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Restrictive policies also override any existing permissive policies on other buckets.
create policy "secure delivery objects are service only"
on storage.objects as restrictive for all to anon, authenticated
using (bucket_id <> 'secure-chat-deliveries')
with check (bucket_id <> 'secure-chat-deliveries');

create policy "secure delivery bucket is service only"
on storage.buckets as restrictive for all to anon, authenticated
using (id <> 'secure-chat-deliveries')
with check (id <> 'secure-chat-deliveries');

create table public.secure_chat_deliveries (
  message_id uuid primary key references public.messages(id) on delete cascade,
  file_name text not null check (length(file_name) between 1 and 255),
  page_count integer not null check (page_count between 1 and 200),
  preview_pages integer[] not null check (cardinality(preview_pages) between 1 and 5),
  paid boolean not null default false,
  approved boolean not null default false check (not approved or paid),
  created_by uuid not null,
  updated_by uuid not null,
  updated_at timestamptz not null default now(),
  check (array_position(preview_pages, null) is null
         and 0 < all(preview_pages) and page_count >= all(preview_pages))
);
alter table public.secure_chat_deliveries enable row level security;
revoke all on public.secure_chat_deliveries from public, anon, authenticated;
grant select, insert, update, delete on public.secure_chat_deliveries to service_role;

-- Create the chat message and its access-control state in a single transaction.
create function public.create_secure_chat_delivery(
  p_message_id uuid, p_assignment_id uuid, p_staff_id uuid, p_staff_name text,
  p_body text, p_file_name text, p_page_count integer, p_preview_pages integer[],
  p_paid boolean, p_approved boolean
) returns void language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.messages
    (id, assignment_id, sender_type, sender_name, body, visible_to_writer)
  values
    (p_message_id, p_assignment_id, 'staff', p_staff_name, p_body, false);
  insert into public.secure_chat_deliveries
    (message_id, file_name, page_count, preview_pages, paid, approved, created_by, updated_by)
  values
    (p_message_id, p_file_name, p_page_count, p_preview_pages, p_paid, p_approved,
     p_staff_id, p_staff_id);
end;
$$;
revoke all on function public.create_secure_chat_delivery(uuid, uuid, uuid, text, text, text, integer, integer[], boolean, boolean)
  from public, anon, authenticated;
grant execute on function public.create_secure_chat_delivery(uuid, uuid, uuid, text, text, text, integer, integer[], boolean, boolean)
  to service_role;
commit;
