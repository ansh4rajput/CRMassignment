begin;

update storage.buckets
set public = false,
    allowed_mime_types = array[
      'application/pdf', 'image/jpeg', 'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    ]
where id = 'secure-chat-deliveries';

-- Legacy deliveries retain their PDF metadata and object paths. New messages
-- keep payment and approval here and put the file metadata in child rows.
alter table public.secure_chat_deliveries
  alter column file_name drop not null,
  alter column page_count drop not null,
  alter column preview_pages drop not null,
  alter column preview_mode drop not null,
  add constraint secure_delivery_legacy_metadata_check check (
    (file_name is null and page_count is null and preview_pages is null and preview_mode is null)
    or
    (file_name is not null and page_count is not null and preview_pages is not null and preview_mode is not null)
  );

create table public.secure_chat_delivery_files (
  id uuid primary key,
  message_id uuid not null references public.secure_chat_deliveries(message_id) on delete cascade,
  position integer not null check (position between 1 and 10),
  file_name text not null check (length(file_name) between 1 and 255),
  format text not null check (format in ('pdf', 'doc', 'docx', 'ppt', 'pptx')),
  page_count integer,
  unique (message_id, position),
  check ((format = 'pdf' and page_count is not null and page_count between 1 and 200)
    or (format <> 'pdf' and page_count is null))
);
alter table public.secure_chat_delivery_files enable row level security;
revoke all on public.secure_chat_delivery_files from public, anon, authenticated;
grant select, insert, delete on public.secure_chat_delivery_files to service_role;

create function public.create_secure_chat_delivery_batch(
  p_message_id uuid, p_assignment_id uuid, p_staff_id uuid, p_staff_name text,
  p_body text, p_files jsonb, p_paid boolean, p_approved boolean
) returns void language plpgsql security invoker set search_path = '' as $$
begin
  if p_files is null or jsonb_typeof(p_files) <> 'array' then
    raise exception 'Secure delivery requires a file list.';
  end if;
  if jsonb_array_length(p_files) not between 1 and 10 then
    raise exception 'Secure delivery requires 1 to 10 files.';
  end if;

  insert into public.messages
    (id, assignment_id, sender_type, sender_name, body, visible_to_writer)
  values
    (p_message_id, p_assignment_id, 'staff', p_staff_name, p_body, false);
  insert into public.secure_chat_deliveries
    (message_id, preview_mode, paid, approved, created_by, updated_by)
  values (p_message_id, null, p_paid, p_approved, p_staff_id, p_staff_id);
  insert into public.secure_chat_delivery_files
    (id, message_id, position, file_name, format, page_count)
  select (file->>'id')::uuid, p_message_id, position, file->>'file_name',
    file->>'format', (file->>'page_count')::integer
  from jsonb_array_elements(p_files) with ordinality as files(file, position);
  if (select sum(page_count) from public.secure_chat_delivery_files where message_id = p_message_id) > 200 then
    raise exception 'PDFs can have up to 200 pages combined.';
  end if;
end;
$$;
revoke all on function public.create_secure_chat_delivery_batch(uuid, uuid, uuid, text, text, jsonb, boolean, boolean)
  from public, anon, authenticated;
grant execute on function public.create_secure_chat_delivery_batch(uuid, uuid, uuid, text, text, jsonb, boolean, boolean)
  to service_role;

-- The existing CRM queue still cleans legacy paths. Queue batch objects in
-- the same transaction that deletes the corresponding file rows.
create function public.queue_secure_delivery_file_cleanup()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare folder text := 'deliveries/' || old.message_id::text || '/' || old.id::text || '/';
begin
  insert into public.crm_storage_cleanup(bucket, path)
  select 'secure-chat-deliveries', folder || 'original.' || old.format
  union all
  select 'secure-chat-deliveries', folder || 'preview-' || page::text || '.jpg'
  from generate_series(1, old.page_count * 3 / 10) as pages(page)
  on conflict (bucket, path) do nothing;
  return old;
end;
$$;
revoke all on function public.queue_secure_delivery_file_cleanup() from public, anon, authenticated;
grant execute on function public.queue_secure_delivery_file_cleanup() to service_role;
create trigger secure_delivery_file_cleanup after delete on public.secure_chat_delivery_files
  for each row execute function public.queue_secure_delivery_file_cleanup();

commit;
