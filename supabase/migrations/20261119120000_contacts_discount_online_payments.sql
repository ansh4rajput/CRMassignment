-- Additive only: new tables/columns, nothing existing is altered or dropped.
begin;

-- Contacts a client refers. Staff verify them by hand (LinkedIn/Google profile + active WhatsApp).
create table if not exists public.client_contacts (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on update cascade on delete cascade,
  name text not null,
  university text not null,
  phone text not null,
  phone_normalized text not null,
  email text,
  status text not null default 'pending' check (status in ('pending', 'verified', 'rejected')),
  profile_checked boolean not null default false,
  whatsapp_active boolean not null default false,
  verification_note text,
  verified_by_staff_id uuid references public.staff_users(id) on update cascade on delete set null,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint client_contacts_verified_needs_checks
    check (status <> 'verified' or (profile_checked and whatsapp_active))
);

create unique index if not exists client_contacts_client_phone_uidx
  on public.client_contacts (client_id, phone_normalized);

-- One verified referral per real person, across all clients.
create unique index if not exists client_contacts_verified_phone_uidx
  on public.client_contacts (phone_normalized) where status = 'verified';

create index if not exists client_contacts_client_status_idx
  on public.client_contacts (client_id, status);

-- One row per checkout attempt. The server computes every amount; the browser never sets one.
create table if not exists public.payment_intents (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments(id) on update cascade on delete cascade,
  client_id uuid not null references public.clients(id) on update cascade on delete cascade,
  currency text not null,
  gross_amount numeric(12, 2) not null check (gross_amount > 0),
  discount_amount numeric(12, 2) not null default 0 check (discount_amount >= 0),
  net_amount numeric(12, 2) not null check (net_amount > 0),
  discount_reason text,
  provider text not null default 'cashfree',
  payment_session_id text,
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'expired')),
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists payment_intents_assignment_idx on public.payment_intents (assignment_id, created_at desc);

alter table public.payments
  add column if not exists payment_intent_id uuid references public.payment_intents(id) on update cascade on delete set null;

-- A gateway payment can only ever create one ledger row.
create unique index if not exists payments_payment_intent_uidx
  on public.payments (payment_intent_id) where payment_intent_id is not null;

alter table public.clients
  add column if not exists discount_redeemed_at timestamptz,
  add column if not exists payment_reminders_paused boolean not null default false;

alter table public.client_contacts enable row level security;
alter table public.payment_intents enable row level security;

commit;
