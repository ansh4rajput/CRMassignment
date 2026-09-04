create table if not exists public.email_log (
  id uuid primary key default gen_random_uuid(),
  recipient text not null,
  email_type text not null,
  subject text not null,
  status text not null check (status in ('sent', 'failed', 'skipped')),
  error_message text,
  related_id uuid,
  provider_message_id text,
  created_at timestamptz not null default now()
);

create index if not exists email_log_created_at_idx
  on public.email_log (created_at desc);

create index if not exists email_log_type_status_idx
  on public.email_log (email_type, status);

create index if not exists email_log_related_id_idx
  on public.email_log (related_id)
  where related_id is not null;

comment on table public.email_log is
  'Audit trail of every transactional email the app attempted to send. Written by sendEmail() in src/lib/email.server.ts on success and failure alike, so a missing row means the send was never attempted.';

comment on column public.email_log.email_type is
  'Trigger that produced the email, e.g. client_welcome, writer_welcome, writer_password_reset, payment_recorded, payment_updated.';

comment on column public.email_log.status is
  'sent = provider accepted it; failed = provider rejected or threw; skipped = no recipient address or no RESEND_API_KEY configured.';

comment on column public.email_log.related_id is
  'Client, writer, or assignment the email concerns. Intentionally not a foreign key so the audit trail survives deletion of the underlying record.';

comment on column public.email_log.provider_message_id is
  'Resend message id, for cross-referencing against the Resend dashboard when debugging deliverability.';
