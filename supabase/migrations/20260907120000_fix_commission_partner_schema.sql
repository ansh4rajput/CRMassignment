alter table public.commission_partners
    add column if not exists default_commission_rate numeric(5,2)
    not null default 0;

alter table public.commission_partners
    add column if not exists updated_at timestamptz
    not null default now();

alter table public.commission_partner_clients
    add column if not exists commission_rate numeric(5,2)
    not null default 0;