begin;

create table if not exists public.payment_schedule_items (
  id uuid primary key default gen_random_uuid(),

  assignment_id uuid not null
    references public.assignments(id)
    on update cascade
    on delete cascade,

  amount numeric(12, 2) not null
    check (amount > 0),

  due_date date not null,

  note text,

  created_by_staff_id uuid
    references public.staff_users(id)
    on update cascade
    on delete set null,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  cancelled_at timestamptz
);

alter table public.payments
  add column if not exists payment_schedule_item_id uuid
    references public.payment_schedule_items(id)
    on update cascade
    on delete set null;

create index if not exists payment_schedule_items_assignment_due_idx
  on public.payment_schedule_items (assignment_id, due_date, created_at);

create index if not exists payment_schedule_items_open_due_idx
  on public.payment_schedule_items (due_date, assignment_id)
  where cancelled_at is null;

create index if not exists payments_schedule_item_idx
  on public.payments (payment_schedule_item_id)
  where payment_schedule_item_id is not null;

alter table public.payment_schedule_items enable row level security;

comment on table public.payment_schedule_items is
  'Expected client payment installments. Actual money received continues to live in payments.';

comment on column public.payment_schedule_items.amount is
  'Expected amount for this installment, in the currency of the linked assignment.';

comment on column public.payment_schedule_items.due_date is
  'Calendar date on which this installment is expected.';

comment on column public.payment_schedule_items.cancelled_at is
  'Soft-cancel timestamp. Cancelled schedule items are excluded from upcoming collections.';

comment on column public.payments.payment_schedule_item_id is
  'Optional link from an actual received payment to the expected installment it satisfies.';

commit;