-- Additive migration; apply after secure delivery migrations. No existing records are deleted.
begin;

create table public.crm_recycle_entries (
  kind text not null check (kind in ('client','assignment','file')),
  entity_id text not null,
  label text not null,
  parent_id text,
  deleted_by text not null,
  deleted_by_name text not null,
  deleted_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days'),
  purge_attempted_at timestamptz,
  primary key(kind,entity_id)
);
create index crm_recycle_expiry on public.crm_recycle_entries(expires_at);
create table public.crm_activity_log (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  actor_id text,
  actor_name text not null,
  entity_type text not null,
  entity_id text not null,
  action text not null,
  label text not null,
  before_values jsonb not null default '{}'::jsonb,
  after_values jsonb not null default '{}'::jsonb
);
create index crm_activity_recent on public.crm_activity_log(created_at desc,id desc);
create index crm_activity_entity on public.crm_activity_log(entity_type,entity_id,created_at desc);
create table public.crm_storage_cleanup (
  id bigint generated always as identity primary key,
  bucket text not null check (bucket in ('assignment-files','secure-chat-deliveries')),
  path text not null,
  attempted_at timestamptz,
  created_at timestamptz not null default now(),
  unique(bucket,path)
);
alter table public.crm_recycle_entries enable row level security;
alter table public.crm_activity_log enable row level security;
alter table public.crm_storage_cleanup enable row level security;
revoke all on public.crm_recycle_entries, public.crm_activity_log, public.crm_storage_cleanup from public, anon, authenticated;
grant select,insert,update,delete on public.crm_recycle_entries to service_role;
grant select,insert on public.crm_activity_log to service_role;
grant select,insert,update,delete on public.crm_storage_cleanup to service_role;
grant usage,select on sequence public.crm_activity_log_id_seq, public.crm_storage_cleanup_id_seq to service_role;

create table public.crm_version_counters(group_id uuid primary key,last_version integer not null);
alter table public.crm_version_counters enable row level security;
revoke all on public.crm_version_counters from public,anon,authenticated;
grant select,insert,update on public.crm_version_counters to service_role;

-- Each physical file keeps its identity, permissions and path. Versioning is additive.
alter table public.files
  add column crm_version_group uuid,
  add column crm_version_number integer,
  add column crm_version_label text check (crm_version_label in ('draft','revision','final')),
  add column crm_version_current boolean not null default false,
  add constraint crm_version_valid check (
    (crm_version_group is null and crm_version_number is null and crm_version_label is null and not crm_version_current)
    or (crm_version_group is not null and crm_version_number > 0 and crm_version_label is not null)
  );
create unique index crm_file_version_number on public.files(crm_version_group,crm_version_number) where crm_version_group is not null;
create unique index crm_file_version_current on public.files(crm_version_group) where crm_version_current;

-- Explicit scope: every existing table consulted by normal assignment/client/file workflows.
-- Optional feature tables are included if installed. Keep in sync with crm-visibility.ts.
create function public.crm_visibility_tables() returns text[]
language sql immutable security invoker set search_path='' as $$
 select array['assignment_monthly_progress','assignment_writer_messages','assignments',
 'chat_typing','client_contacts','clients','commission_partner_assignment_settings',
 'commission_partner_clients','files','message_files','messages','partner_support_attachments',
 'partner_support_messages','payment_intents','payment_schedule_items','payments',
 'push_notifications','push_subscriptions','secure_chat_deliveries','timeline_events',
 'writer_assignment_history','writer_file_access','writer_handoffs','writer_message_files']::text[]
$$;

create function public.crm_root_removed(k text, i text) returns boolean
language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.crm_recycle_entries where kind=k and entity_id=i)
$$;

create function public.crm_assignment_removed(i text) returns boolean
language sql stable security invoker set search_path='' as $$
 select i is not null and (public.crm_root_removed('assignment',i) or
 exists(select 1 from public.assignments a where a.id::text=i and public.crm_root_removed('client',a.client_id::text)))
$$;
create function public.crm_file_removed(i text) returns boolean
language sql stable security invoker set search_path='' as $$
 select i is not null and (public.crm_root_removed('file',i) or
 exists(select 1 from public.files f where f.id::text=i and public.crm_assignment_removed(f.assignment_id::text)))
$$;

-- Compute from the trash roots (not cached child flags), so independent deletions
-- survive restoring an ancestor. No deleted record is physically moved during retention.
create function public.crm_is_hidden(t text, r jsonb) returns boolean
language plpgsql stable security invoker set search_path='' as $$
declare mid text := r->>'message_id'; parent_row jsonb;
begin
 if t='clients' and public.crm_root_removed('client',r->>'id') then return true; end if;
 if t='assignments' and public.crm_root_removed('assignment',r->>'id') then return true; end if;
 if t='files' and public.crm_root_removed('file',r->>'id') then return true; end if;
 if public.crm_root_removed('client',r->>'client_id') or public.crm_assignment_removed(r->>'assignment_id') then return true; end if;
 if t in ('push_notifications','push_subscriptions') and r->>'recipient_type'='client' and public.crm_root_removed('client',r->>'recipient_id') then return true; end if;
 if t in ('writer_file_access','message_files','writer_message_files') and public.crm_file_removed(r->>'file_id') then return true; end if;
 if mid is not null then
   if t in ('message_files','secure_chat_deliveries') then
     select to_jsonb(m) into parent_row from public.messages m where m.id::text=mid;
     if parent_row is not null and public.crm_is_hidden('messages',parent_row) then return true; end if;
   elsif t='writer_message_files' and to_regclass('public.assignment_writer_messages') is not null then
     execute 'select to_jsonb(m) from public.assignment_writer_messages m where m.id::text=$1' into parent_row using mid;
     if parent_row is not null and public.crm_is_hidden('assignment_writer_messages',parent_row) then return true; end if;
   elsif t='partner_support_attachments' and to_regclass('public.partner_support_messages') is not null then
     execute 'select to_jsonb(m) from public.partner_support_messages m where m.id::text=$1' into parent_row using mid;
     if parent_row is not null and public.crm_is_hidden('partner_support_messages',parent_row) then return true; end if;
   end if;
 end if;
 return false;
end $$;

create function public.crm_visibility_trigger() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 -- This app uses a server-only service client. Do not permit a browser to set the flag.
 if current_user in ('anon','authenticated') then
   raise exception 'Direct CRM writes are not permitted';
 end if;
 new.crm_hidden := public.crm_is_hidden(tg_table_name,to_jsonb(new));
 if new.crm_hidden and current_setting('crm.visibility_sync',true) is distinct from 'on' then
   raise exception 'Record is in the recycle bin';
 end if;
 return new;
end $$;

do $$
declare t text;
begin
 foreach t in array public.crm_visibility_tables() loop
   if to_regclass(format('public.%I',t)) is null then continue; end if;
   execute format('alter table public.%I add column crm_hidden boolean not null default false',t);
   execute format('create trigger crm_visibility_guard before insert or update on public.%I for each row execute function public.crm_visibility_trigger()',t);
   execute format('alter table public.%I enable row level security',t);
   execute format('create policy crm_hide_recycled on public.%I as restrictive for all to anon,authenticated using (not crm_hidden) with check (not crm_hidden)',t);
 end loop;
end $$;

-- Lock the affected tables before changing trash roots, preventing a concurrent
-- upload/write from slipping between the archive and the visibility refresh.
create function public.crm_lock_visibility() returns void
language plpgsql security invoker set search_path='' as $$
declare t text;
begin
 perform pg_advisory_xact_lock(820137001);
 foreach t in array public.crm_visibility_tables() loop
   if to_regclass(format('public.%I',t)) is not null then
     execute format('lock table public.%I in share row exclusive mode',t);
   end if;
 end loop;
end $$;

create function public.crm_refresh_visibility() returns void
language plpgsql security invoker set search_path='' as $$
declare t text;
begin
 perform set_config('crm.visibility_sync','on',true);
 foreach t in array public.crm_visibility_tables() loop
   if to_regclass(format('public.%I',t)) is not null then
     execute format('update public.%I x set crm_hidden=public.crm_is_hidden(%L,to_jsonb(x)) where crm_hidden is distinct from public.crm_is_hidden(%L,to_jsonb(x))',t,t,t);
   end if;
 end loop;
 perform set_config('crm.visibility_sync','off',true);
end $$;

-- Actor is supplied by the server from the validated staff session, never the browser.
create function public.crm_actor() returns table(id text,name text)
language sql stable security invoker set search_path='' as $$
 select s.id::text,s.name::text from public.staff_users s
 where s.id::text = coalesce(nullif(current_setting('request.headers',true),''),'{}')::jsonb->>'x-crm-staff-id'
$$;
create function public.crm_log(p_type text,p_id text,p_action text,p_label text,p_before jsonb default '{}'::jsonb,p_after jsonb default '{}'::jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare staff_id text; staff_name text;
begin
 select a.id,a.name into staff_id,staff_name from public.crm_actor() a;
 insert into public.crm_activity_log(actor_id,actor_name,entity_type,entity_id,action,label,before_values,after_values)
 values(staff_id,coalesce(staff_name,'System / portal'),p_type,p_id,p_action,left(p_label,500),p_before,p_after);
end $$;

create function public.crm_audit_trigger() returns trigger
language plpgsql security invoker set search_path='' as $$
declare b jsonb := '{}'::jsonb; a jsonb := '{}'::jsonb; r jsonb; fields text[]; k text; old_values jsonb := '{}'::jsonb; new_values jsonb := '{}'::jsonb; et text; label text; eid text;
begin
 if tg_op <> 'INSERT' then b:=to_jsonb(old); end if;
 if tg_op <> 'DELETE' then a:=to_jsonb(new); end if;
 r:=case when tg_op='DELETE' then b else a end;
 if tg_table_name='assignments' then
   et:='assignment'; fields:=array['title','status','priority','deadline','assigned_writer_id','progress','word_count','assessment_type','price','currency']; label:=r->>'title';
 elsif tg_table_name='clients' then
   et:='client'; fields:=array['name','status']; label:=r->>'name';
 elsif tg_table_name='files' then
   et:='file'; fields:=array['file_name','visibility','submission_type','verified_word_count','crm_version_group','crm_version_number','crm_version_label','crm_version_current']; label:=r->>'file_name';
 else
   et:='secure_delivery'; fields:=array['paid','approved']; label:=r->>'file_name';
 end if;
 eid:=coalesce(r->>'id',r->>'message_id');
 foreach k in array fields loop
   if b->k is distinct from a->k then
     if b ? k then old_values:=old_values||jsonb_build_object(k,b->k); end if;
     if a ? k then new_values:=new_values||jsonb_build_object(k,a->k); end if;
   end if;
 end loop;
 -- Note changes are recorded without storing confidential text.
 if tg_table_name='assignments' and tg_op='UPDATE' and b->'internal_notes' is distinct from a->'internal_notes' then
   new_values:=new_values||'{"internal_notes":"changed"}'::jsonb;
 end if;
 if tg_op='UPDATE' and old_values='{}'::jsonb and new_values='{}'::jsonb then return new; end if;
 perform public.crm_log(et,eid,case when tg_op='INSERT' then 'created' when tg_op='DELETE' then 'deleted' else 'updated' end,coalesce(label,eid),old_values,new_values);
 if tg_op='DELETE' then return old; end if; return new;
end $$;

do $$ declare t text; begin
 foreach t in array array['assignments','clients','files','secure_chat_deliveries'] loop
   if to_regclass(format('public.%I',t)) is not null then
     execute format('create trigger crm_audit_changes after insert or update or delete on public.%I for each row execute function public.crm_audit_trigger()',t);
   end if;
 end loop;
end $$;

create function public.crm_archive(p_kind text,p_id text) returns void
language plpgsql security invoker set search_path='' as $$
declare t text; r jsonb; staff_id text; staff_name text;
begin
 select a.id,a.name into staff_id,staff_name from public.crm_actor() a;
 if staff_id is null then raise exception 'Staff authentication required'; end if;
 t:=case p_kind when 'client' then 'clients' when 'assignment' then 'assignments' when 'file' then 'files' end;
 if t is null then raise exception 'Invalid item type'; end if;
 perform public.crm_lock_visibility();
 execute format('select to_jsonb(x) from public.%I x where id::text=$1 and not crm_hidden',t) into r using p_id;
 if r is null then raise exception 'Item not found or already recycled'; end if;
 -- Do not archive records with an in-flight payment order; avoid disrupting the existing checkout.
 if p_kind in ('client','assignment') and to_regclass('public.payment_intents') is not null then
   if exists(select 1 from public.payment_intents i join public.assignments a on a.id=i.assignment_id
     where i.status='pending' and (a.id::text=p_id and p_kind='assignment' or a.client_id::text=p_id and p_kind='client')) then
     raise exception 'Cannot recycle while an online payment is pending';
   end if;
 end if;
 insert into public.crm_recycle_entries(kind,entity_id,label,parent_id,deleted_by,deleted_by_name)
 values(p_kind,p_id,coalesce(r->>'title',r->>'file_name',r->>'name',p_id),coalesce(r->>'assignment_id',r->>'client_id'),staff_id,staff_name);
 perform public.crm_refresh_visibility();
 perform public.crm_log(p_kind,p_id,'recycled',coalesce(r->>'title',r->>'file_name',r->>'name',p_id));
end $$;

create function public.crm_restore(p_kind text,p_id text) returns void
language plpgsql security invoker set search_path='' as $$
declare e public.crm_recycle_entries;
begin
 if not exists(select 1 from public.crm_actor()) then raise exception 'Staff authentication required'; end if;
 perform public.crm_lock_visibility();
 select * into e from public.crm_recycle_entries where kind=p_kind and entity_id=p_id;
 if not found or e.expires_at<=now() then raise exception 'Item not found or retention expired'; end if;
 if (p_kind='assignment' and public.crm_root_removed('client',e.parent_id))
 or (p_kind='file' and public.crm_assignment_removed(e.parent_id)) then
   raise exception 'Restore the parent client or assignment first';
 end if;
 delete from public.crm_recycle_entries where kind=p_kind and entity_id=p_id;
 perform public.crm_refresh_visibility();
 perform public.crm_log(p_kind,p_id,'restored',e.label);
end $$;

-- Queue object cleanup in the same transaction as the permanent database deletion.
-- Existing FK restrictions fail closed: the archived record remains if DELETE fails.
create function public.crm_purge(p_kind text,p_id text,p_early boolean default false) returns void
language plpgsql security invoker set search_path='' as $$
declare e public.crm_recycle_entries; assignment_ids text[]; file_ids text[]; msg_ids text[]; t text;
begin
 if p_early and not exists(select 1 from public.crm_actor()) then raise exception 'Staff authentication required'; end if;
 perform public.crm_lock_visibility();
 select * into e from public.crm_recycle_entries where kind=p_kind and entity_id=p_id;
 if not found then return; end if;
 if not p_early and e.expires_at>now() then raise exception 'Retention has not expired'; end if;
 select coalesce(array_agg(id::text),'{}') into assignment_ids from public.assignments where
   (p_kind='assignment' and id::text=p_id) or (p_kind='client' and client_id::text=p_id);
 select coalesce(array_agg(id::text),'{}') into file_ids from public.files where
   (p_kind='file' and id::text=p_id) or assignment_id::text=any(assignment_ids);
 insert into public.crm_storage_cleanup(bucket,path)
 select distinct 'assignment-files',storage_path from public.files where id::text=any(file_ids) and storage_path is not null
 on conflict(bucket,path) do nothing;
 select coalesce(array_agg(id::text),'{}') into msg_ids from public.messages where assignment_id::text=any(assignment_ids) or (p_kind='client' and client_id::text=p_id);
 if to_regclass('public.secure_chat_deliveries') is not null then
   insert into public.crm_storage_cleanup(bucket,path)
   select 'secure-chat-deliveries','deliveries/'||message_id::text||'/original.pdf' from public.secure_chat_deliveries where message_id::text=any(msg_ids)
   union all
   select 'secure-chat-deliveries','deliveries/'||message_id::text||'/preview-'||p::text||'.jpg'
     from public.secure_chat_deliveries cross join lateral unnest(preview_pages) p where message_id::text=any(msg_ids)
   on conflict(bucket,path) do nothing;
 end if;
 perform set_config('crm.visibility_sync','on',true);
 if p_kind='client' then
   -- Match the previous application deletion order.
   delete from public.assignments where id::text=any(assignment_ids);
   delete from public.clients where id::text=p_id;
 elsif p_kind='assignment' then
   delete from public.assignments where id::text=p_id;
 elsif p_kind='file' then
   delete from public.files where id::text=p_id;
 else raise exception 'Invalid item type'; end if;
 -- If the installed schema does not cascade core child records, keep the
 -- entire archive transaction intact instead of exposing or orphaning them.
 if exists(select 1 from public.assignments where id::text=any(assignment_ids))
 or exists(select 1 from public.files where id::text=any(file_ids))
 or exists(select 1 from public.messages where id::text=any(msg_ids)) then
   raise exception 'Dependent records remain; review database foreign keys before purging';
 end if;
 delete from public.crm_recycle_entries where (kind=p_kind and entity_id=p_id)
   or (kind='assignment' and entity_id=any(assignment_ids)) or (kind='file' and entity_id=any(file_ids));
 perform set_config('crm.visibility_sync','off',true);
 perform public.crm_log(p_kind,p_id,'purged',e.label);
end $$;

-- Link a freshly uploaded, internal file to the selected existing version.
create function public.crm_link_version(p_assignment text,p_base text,p_file text,p_label text) returns void
language plpgsql security invoker set search_path='' as $$
declare b public.files; n public.files; g uuid; next_version integer;
begin
 if not exists(select 1 from public.crm_actor()) then raise exception 'Staff authentication required'; end if;
 if p_label not in ('draft','revision','final') or p_base=p_file then raise exception 'Invalid version'; end if;
 perform public.crm_lock_visibility();
 select * into b from public.files where id::text=p_base and assignment_id::text=p_assignment and not crm_hidden;
 select * into n from public.files where id::text=p_file and assignment_id::text=p_assignment and not crm_hidden and uploader_type='staff' and visibility='internal';
 if b.id is null or n.id is null then raise exception 'Invalid version files'; end if;
 if n.crm_version_group is not null then
   if n.crm_version_group=b.crm_version_group and n.crm_version_label=p_label then return; end if;
   raise exception 'Invalid version files';
 end if;
 g:=coalesce(b.crm_version_group,b.id::uuid);
 if b.crm_version_group is null then
   update public.files set crm_version_group=g,crm_version_number=1,crm_version_label=case when submission_type::text in ('draft','revision','final') then submission_type::text else 'draft' end,crm_version_current=true where id=b.id;
 end if;
 insert into public.crm_version_counters(group_id,last_version) values(g,coalesce((select max(crm_version_number) from public.files where crm_version_group=g),0)+1)
 on conflict(group_id) do update set last_version=public.crm_version_counters.last_version+1
 returning last_version into next_version;
 -- A previously deleted version may still be current; do not mutate archived rows silently.
 perform set_config('crm.visibility_sync','on',true);
 update public.files set crm_version_current=false where crm_version_group=g and crm_version_current;
 update public.files set crm_version_group=g,crm_version_number=next_version,crm_version_label=p_label,crm_version_current=true where id=n.id;
 perform set_config('crm.visibility_sync','off',true);
end $$;
create function public.crm_make_current(p_assignment text,p_file text) returns void
language plpgsql security invoker set search_path='' as $$
declare g uuid;
begin
 if not exists(select 1 from public.crm_actor()) then raise exception 'Staff authentication required'; end if;
 perform public.crm_lock_visibility();
 select crm_version_group into g from public.files where id::text=p_file and assignment_id::text=p_assignment and not crm_hidden;
 if g is null then raise exception 'Version not found'; end if;
 perform set_config('crm.visibility_sync','on',true);
 update public.files set crm_version_current=false where crm_version_group=g and crm_version_current;
 update public.files set crm_version_current=true where id::text=p_file;
 perform set_config('crm.visibility_sync','off',true);
end $$;

-- All helpers / RPCs are server-only; no browser can invoke any mutation directly.
do $$ declare f record; begin
 for f in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in
 ('crm_visibility_tables','crm_root_removed','crm_assignment_removed','crm_file_removed','crm_is_hidden','crm_visibility_trigger','crm_lock_visibility','crm_refresh_visibility','crm_actor','crm_log','crm_audit_trigger','crm_archive','crm_restore','crm_purge','crm_link_version','crm_make_current')
 loop
   execute format('revoke all on function %s from public,anon,authenticated',f.signature);
   execute format('grant execute on function %s to service_role',f.signature);
 end loop;
end $$;
notify pgrst, 'reload schema';
commit;
