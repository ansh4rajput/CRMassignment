-- Enforce the business rule: one client can belong to only one Commission Partner.
create unique index if not exists commission_partner_clients_one_partner_per_client_idx
  on public.commission_partner_clients (client_id);

-- Store commission and inclusion at assignment level.
create table if not exists public.commission_partner_assignment_settings (
  partner_id uuid not null
    references public.commission_partners(id) on delete cascade,
  assignment_id uuid not null
    references public.assignments(id) on delete cascade,
  commission_rate numeric(5, 2) not null default 0
    check (commission_rate >= 0 and commission_rate <= 100),
  is_included boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (partner_id, assignment_id)
);

create index if not exists commission_partner_assignment_settings_assignment_idx
  on public.commission_partner_assignment_settings (assignment_id);

alter table public.commission_partner_assignment_settings enable row level security;

comment on table public.commission_partner_assignment_settings is
  'Server-managed per-assignment commission configuration for Commission Partners.';

-- Backfill existing partner/client assignments using the commission rate that is
-- already stored on commission_partner_clients. This preserves Vinay's existing
-- 6% setup and other existing partner rates.
insert into public.commission_partner_assignment_settings (
  partner_id,
  assignment_id,
  commission_rate,
  is_included
)
select
  cpc.partner_id,
  a.id,
  cpc.commission_rate,
  true
from public.commission_partner_clients cpc
join public.assignments a
  on a.client_id = cpc.client_id
where a.status <> 'cancelled'
on conflict (partner_id, assignment_id) do nothing;