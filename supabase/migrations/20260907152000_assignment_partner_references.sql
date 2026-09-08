begin;

-- Give every assignment a stable, non-sensitive reference that can be shown
-- instead of the real assignment title in Commission Partner management.
create sequence if not exists public.assignment_partner_reference_seq
  as bigint
  start with 1001
  increment by 1
  minvalue 1;

alter table public.assignments
  add column if not exists partner_reference bigint;

alter table public.assignments
  alter column partner_reference
  set default nextval('public.assignment_partner_reference_seq');

alter sequence public.assignment_partner_reference_seq
  owned by public.assignments.partner_reference;

-- If this migration is retried after a partial run, move the sequence beyond
-- every reference that already exists before filling any missing values.
select setval(
  'public.assignment_partner_reference_seq',
  greatest(coalesce(max(partner_reference), 1000), 1000),
  true
)
from public.assignments;

update public.assignments
set partner_reference = nextval('public.assignment_partner_reference_seq')
where partner_reference is null;

-- Keep future sequence values beyond the completed backfill.
select setval(
  'public.assignment_partner_reference_seq',
  greatest(coalesce(max(partner_reference), 1000), 1000),
  true
)
from public.assignments;

alter table public.assignments
  alter column partner_reference set not null;

create unique index if not exists assignments_partner_reference_key
  on public.assignments (partner_reference);

comment on column public.assignments.partner_reference is
  'Stable non-sensitive assignment reference used in Commission Partner-facing/admin commission views.';

commit;
