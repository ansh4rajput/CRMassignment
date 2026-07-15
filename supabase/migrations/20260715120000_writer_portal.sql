begin;

create extension if not exists pgcrypto;

create sequence if not exists public.writer_code_sequence
  start with 1
  increment by 1
  minvalue 1
  no cycle;

create table if not exists public.writers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null
);

alter table public.writers
  add column if not exists writer_code text;

alter table public.writers
  add column if not exists portal_token_hash text;

alter table public.writers
  add column if not exists portal_password_hash text;

alter table public.writers
  add column if not exists status text default 'active';

alter table public.writers
  add column if not exists created_at timestamptz default now();

alter table public.writers
  add column if not exists updated_at timestamptz default now();

update public.writers
set status = 'active'
where status is null
   or status not in ('active', 'disabled');

update public.writers
set created_at = now()
where created_at is null;

update public.writers
set updated_at = now()
where updated_at is null;

update public.writers
set portal_token_hash = encode(gen_random_bytes(32), 'hex')
where portal_token_hash is null
   or btrim(portal_token_hash) = '';

create or replace function public.assign_writer_code()
returns trigger
language plpgsql
as $$
begin
  if new.writer_code is null or btrim(new.writer_code) = '' then
    new.writer_code :=
      'WR-' ||
      lpad(
        nextval('public.writer_code_sequence')::text,
        4,
        '0'
      );
  end if;

  return new;
end;
$$;

drop trigger if exists writers_assign_code
on public.writers;

create trigger writers_assign_code
before insert
on public.writers
for each row
execute function public.assign_writer_code();

-- Backfill Writer IDs for existing records.
do $$
declare
  writer_record record;
begin
  for writer_record in
    select id
    from public.writers
    where writer_code is null
       or btrim(writer_code) = ''
    order by created_at, id
  loop
    update public.writers
    set writer_code =
      'WR-' ||
      lpad(
        nextval('public.writer_code_sequence')::text,
        4,
        '0'
      )
    where id = writer_record.id;
  end loop;
end
$$;

create or replace function public.set_writer_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists writers_set_updated_at
on public.writers;

create trigger writers_set_updated_at
before update
on public.writers
for each row
execute function public.set_writer_updated_at();

create unique index if not exists writers_writer_code_unique_idx
  on public.writers (writer_code);

create unique index if not exists writers_email_lower_unique_idx
  on public.writers (lower(email));

create unique index if not exists writers_portal_token_hash_unique_idx
  on public.writers (portal_token_hash);

alter table public.writers
  alter column writer_code set not null;

alter table public.writers
  alter column portal_token_hash set not null;

alter table public.writers
  alter column status set default 'active';

alter table public.writers
  alter column status set not null;

alter table public.writers
  alter column created_at set default now();

alter table public.writers
  alter column created_at set not null;

alter table public.writers
  alter column updated_at set default now();

alter table public.writers
  alter column updated_at set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'writers_status_check'
      and conrelid = 'public.writers'::regclass
  ) then
    alter table public.writers
      add constraint writers_status_check
      check (status in ('active', 'disabled'));
  end if;
end
$$;

create table if not exists public.writer_portal_sessions (
  id text primary key,

  writer_id uuid not null
    references public.writers(id)
    on update cascade
    on delete cascade,

  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists writer_portal_sessions_writer_idx
  on public.writer_portal_sessions (writer_id);

create index if not exists writer_portal_sessions_expires_idx
  on public.writer_portal_sessions (expires_at);

alter table public.assignments
  add column if not exists assigned_writer_id uuid;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'assignments_assigned_writer_id_fkey'
  ) then
    alter table public.assignments
      add constraint assignments_assigned_writer_id_fkey
      foreign key (assigned_writer_id)
      references public.writers(id)
      on update cascade
      on delete set null;
  end if;
end
$$;

create index if not exists assignments_assigned_writer_id_idx
  on public.assignments (assigned_writer_id);

create table if not exists public.writer_file_access (
  id uuid primary key default gen_random_uuid(),

  assignment_id uuid not null
    references public.assignments(id)
    on update cascade
    on delete cascade,

  file_id uuid not null
    references public.files(id)
    on update cascade
    on delete cascade,

  writer_id uuid not null
    references public.writers(id)
    on update cascade
    on delete cascade,

  assigned_by_staff_id uuid
    references public.staff_users(id)
    on update cascade
    on delete set null,

  assigned_at timestamptz not null default now(),
  revoked_at timestamptz
);

create index if not exists writer_file_access_assignment_idx
  on public.writer_file_access (assignment_id);

create index if not exists writer_file_access_writer_idx
  on public.writer_file_access (writer_id);

create index if not exists writer_file_access_file_idx
  on public.writer_file_access (file_id);

create unique index if not exists writer_file_access_one_active_writer_idx
  on public.writer_file_access (file_id)
  where revoked_at is null;

commit;