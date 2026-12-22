-- Preserve already-delivered manual previews; all new app deliveries use 30%.
-- The database derives the allowed page indexes independently of the browser.
begin;

create function public.secure_delivery_30_percent_pages(p_page_count integer)
returns integer[] language sql immutable strict security invoker
set search_path = '' as $$
  select coalesce(array_agg(page order by page), '{}'::integer[])
  from generate_series(1, (p_page_count * 3 + 9) / 10) as pages(page);
$$;
revoke all on function public.secure_delivery_30_percent_pages(integer)
  from public, anon, authenticated;
grant execute on function public.secure_delivery_30_percent_pages(integer)
  to service_role;

alter table public.secure_chat_deliveries
  add column preview_mode text not null default 'manual',
  drop constraint secure_chat_deliveries_preview_pages_check,
  add constraint secure_delivery_preview_policy_check check (
    (preview_mode = 'manual' and cardinality(preview_pages) between 1 and 5)
    or
    (preview_mode = 'automatic_30'
     and preview_pages = public.secure_delivery_30_percent_pages(page_count))
  );

-- The old RPC remains service-only for backward-compatible migration/rollout.
-- The new server code cannot choose pages: the new RPC accepts no page list.
create function public.create_automatic_secure_chat_delivery(
  p_message_id uuid, p_assignment_id uuid, p_staff_id uuid, p_staff_name text,
  p_body text, p_file_name text, p_page_count integer,
  p_paid boolean, p_approved boolean
) returns void language plpgsql security invoker set search_path = '' as $$
begin
  if p_page_count is null or p_page_count < 1 or p_page_count > 200 then
    raise exception 'PDF must have between 1 and 200 pages.';
  end if;
  insert into public.messages
    (id, assignment_id, sender_type, sender_name, body, visible_to_writer)
  values
    (p_message_id, p_assignment_id, 'staff', p_staff_name, p_body, false);
  insert into public.secure_chat_deliveries
    (message_id, file_name, page_count, preview_pages, preview_mode,
     paid, approved, created_by, updated_by)
  values
    (p_message_id, p_file_name, p_page_count,
     public.secure_delivery_30_percent_pages(p_page_count), 'automatic_30',
     p_paid, p_approved, p_staff_id, p_staff_id);
end;
$$;
revoke all on function public.create_automatic_secure_chat_delivery(uuid, uuid, uuid, text, text, text, integer, boolean, boolean)
  from public, anon, authenticated;
grant execute on function public.create_automatic_secure_chat_delivery(uuid, uuid, uuid, text, text, text, integer, boolean, boolean)
  to service_role;
commit;
