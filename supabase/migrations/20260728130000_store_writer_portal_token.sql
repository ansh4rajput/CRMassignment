alter table public.writers
  add column if not exists portal_token_value text;

create unique index if not exists writers_portal_token_value_unique_idx
  on public.writers (portal_token_value)
  where portal_token_value is not null;

comment on column public.writers.portal_token_value is
  'Current raw writer portal token. Read only by authenticated staff server functions so admins can copy the existing link.';
