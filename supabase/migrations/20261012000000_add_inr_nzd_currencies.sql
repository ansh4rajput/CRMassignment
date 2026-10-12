alter table public.assignments
  drop constraint if exists assignments_currency_check;

alter table public.assignments
  add constraint assignments_currency_check
  check (currency in ('USD', 'AUD', 'CAD', 'GBP', 'INR', 'NZD'));

-- Keep partner payouts compatible with the central currency dropdown.
alter table public.commission_partner_payouts
  drop constraint if exists commission_partner_payouts_currency_check;

alter table public.commission_partner_payouts
  add constraint commission_partner_payouts_currency_check
  check (currency in ('USD', 'GBP', 'EUR', 'INR', 'AUD', 'CAD', 'NZD'));