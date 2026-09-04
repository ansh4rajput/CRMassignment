alter table public.assignments
  add column currency text not null default 'USD'
  check (currency in ('USD', 'AUD', 'CAD', 'GBP'));

comment on column public.assignments.currency is 'Currency the assignment price and its payments are quoted/recorded in.';
