create table if not exists public.commission_partners (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text,
  phone text,
  partner_code text not null unique,
  default_commission_rate numeric(5, 2) not null default 0
    check (default_commission_rate >= 0 and default_commission_rate <= 100),
  access_token text not null unique default encode(gen_random_bytes(24), 'hex'),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.commission_partner_clients (
  partner_id uuid not null references public.commission_partners(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  commission_rate numeric(5, 2) not null default 0 check (commission_rate >= 0 and commission_rate <= 100),
  created_at timestamptz not null default now(),
  primary key (partner_id, client_id)
);

create table if not exists public.partner_support_messages (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.commission_partners(id) on delete cascade,
  sender_type text not null check (sender_type in ('partner', 'staff')),
  sender_name text not null,
  category text check (
    category is null or category in (
      'incorrect_payment',
      'incorrect_commission',
      'client_information',
      'assignment_update',
      'payout_issue',
      'other'
    )
  ),
  client_id uuid references public.clients(id) on delete set null,
  assignment_id uuid references public.assignments(id) on delete set null,
  body text not null check (char_length(body) between 1 and 12000),
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.partner_support_attachments (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.commission_partners(id) on delete cascade,
  message_id uuid references public.partner_support_messages(id) on delete cascade,
  uploader_type text not null check (uploader_type in ('partner', 'staff')),
  file_name text not null,
  storage_path text not null unique,
  file_size bigint not null check (file_size > 0 and file_size <= 26214400),
  mime_type text,
  created_at timestamptz not null default now()
);

create table if not exists public.commission_partner_payouts (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.commission_partners(id) on delete cascade,
  amount numeric(14, 2) not null check (amount > 0),
  currency text not null check (currency in ('USD', 'GBP', 'EUR', 'INR', 'AUD', 'CAD')),
  status text not null default 'scheduled' check (status in ('scheduled', 'paid', 'cancelled')),
  scheduled_for date,
  paid_at timestamptz,
  reference text,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists commission_partner_clients_client_idx
  on public.commission_partner_clients (client_id);
create index if not exists partner_support_messages_partner_created_idx
  on public.partner_support_messages (partner_id, created_at desc);
create index if not exists partner_support_messages_staff_unread_idx
  on public.partner_support_messages (created_at desc)
  where sender_type = 'partner' and read_at is null;
create index if not exists partner_support_attachments_message_idx
  on public.partner_support_attachments (message_id);
create index if not exists commission_partner_payouts_partner_date_idx
  on public.commission_partner_payouts (partner_id, created_at desc);

alter table public.commission_partners enable row level security;
alter table public.commission_partner_clients enable row level security;
alter table public.partner_support_messages enable row level security;
alter table public.partner_support_attachments enable row level security;
alter table public.commission_partner_payouts enable row level security;

-- These tables are intentionally server-managed. Portal tokens are verified by
-- server functions using the service-role client; no browser receives direct table access.

alter table public.push_subscriptions
  drop constraint if exists push_subscriptions_recipient_type_check;
alter table public.push_subscriptions
  add constraint push_subscriptions_recipient_type_check
  check (recipient_type in ('staff', 'client', 'writer', 'partner'));

alter table public.push_notifications
  drop constraint if exists push_notifications_recipient_type_check;
alter table public.push_notifications
  add constraint push_notifications_recipient_type_check
  check (recipient_type in ('staff', 'client', 'writer', 'partner'));

alter table public.push_notifications
  drop constraint if exists push_notifications_category_check;
alter table public.push_notifications
  add constraint push_notifications_category_check
  check (
    category in (
      'client_message',
      'writer_message',
      'partner_message',
      'admin_message',
      'assignment',
      'file',
      'test'
    )
  );

comment on table public.commission_partners is
  'Restricted read-only CRM identities for commission partners.';
comment on table public.partner_support_messages is
  'Auditable support conversation between a commission partner and CRM staff.';
