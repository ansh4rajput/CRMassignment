# Setup and configuration

## Prerequisites

- Node.js 22.18+ and npm.
- An isolated Supabase project with an appropriate base database schema and the `assignment-files` storage bucket.
- Optional sandbox/test accounts for external services.

Install locked dependencies with `npm ci`. The initial clean-install check identified a lockfile mismatch (missing `lru-cache@11.6.3`); maintainers must regenerate and review the lockfile and verify a clean install before the setup can be treated as reproducible. Copy `.env.example` to a local `.env` file. Never commit the populated file. Start Vite with `npm run dev`.

## Environment variables

| Variables | Purpose |
| --- | --- |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Required for database and storage operations; server-only credentials |
| `APP_BASE_URL` | Explicit environment-specific application base URL used for links |
| `RESEND_API_KEY`, `EMAIL_FROM` | Optional mail delivery |
| `CRON_SECRET` | Authorization for scheduled API requests; use a long randomly generated value |
| `DEADLINE_REMINDER_RECIPIENTS`, `DEADLINE_REMINDER_TIMEZONE` | Explicit deadline-reminder destination addresses and timezone |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_ENDPOINT` | Optional Cloudflare R2 storage; larger files may require it; endpoint override is optional |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Optional browser push; generate development keys with `npm run push:generate-keys` |
| `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, `CASHFREE_ENV` | Optional checkout; keep keys blank until testing, use `sandbox` rather than production |
| `PAYMENT_REMINDERS_ENABLED`, `PAYMENT_REMINDER_TIMEZONE` | Optional payment reminders; keep disabled until validated |

Deadline-reminder code has preconfigured fallback recipients. Always configure your own permitted test recipients before running any reminder job. Ensure that test URLs and recipient addresses do not target the production deployment or real customers.

## Database and account setup

The SQL files in `supabase/migrations/` evolve the database but do not supply a verified complete initial schema. Some migrations alter or reference existing assignments, files and staff tables. A maintainer must supply a reviewed schema-only bootstrap (no production rows) before a clean installation can be supported.

Once the base schema is established, review and apply migrations in timestamp order to the isolated database and validate tables, constraints, indexes, storage access and role checks. Never run this procedure against the live database without a backup and approved migration plan.

The repository contains `scripts/seed-staff.ts` for creating a staff user when the schema is ready. Follow its usage comment with a development-only account; handle passwords privately and avoid recording them in terminal history or shared logs.

## Deployment

The Vite configuration uses TanStack Start and Nitro's Vercel preset. The repository's `vercel.json` defines scheduled tasks. Deployment requires appropriate environment settings and explicit validation of scheduled tasks, webhooks, permissions and isolated data. Do not enable production email, reminders or real payments during testing.

The documented configuration is based on the existing source. Full local startup and deployment with a fresh database require the integration checks in [release-readiness.md](release-readiness.md).
