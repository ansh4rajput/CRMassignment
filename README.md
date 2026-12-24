# CRM Assignment Management

A web-based CRM for managing client requests, work assignments, staff and writer workflows, partner coordination, documents, messaging and payments. This repository contains the application source code, including its role-based interfaces and database migrations.

## Features

- Staff dashboard, deadline tracking, searchable assignments and client records.
- Writer portal, assignment handoffs, progress and word-count reporting.
- Client and partner portals, file previews, document sharing and messaging.
- Partner commissions, payment schedules, multi-currency amounts and optional Cashfree checkout.
- Optional email, web push and scheduled reminders.

## Technology

TypeScript, React, TanStack Start, Vite, Tailwind CSS, and Supabase (PostgreSQL and Storage). The server uses custom session and role checks. Optional integrations include Cloudflare R2, Resend, web push and Cashfree.

## Development

Use Node.js 22.18+ and npm. Clone the repository and install dependencies:

```bash
git clone https://github.com/ansh4rajput/CRMassignment.git
cd CRMassignment
npm ci
cp .env.example .env
```

On Windows PowerShell, replace the final command with `Copy-Item .env.example .env`.

Configure an isolated development database and the server-side environment variables described in [Setup and configuration](docs/setup.md). **The database migrations currently assume an existing base schema; a clean database cannot be assumed to work from these migration files alone.** Do not connect a development checkout to live client data.

```bash
npm run dev
```

Open the local URL printed by Vite.

## Verification

```bash
npm run lint
npm run build
node --experimental-strip-types --test tests/*.test.mjs
```

The unit tests cover selected pure utility functions without a database or external services. They do not establish end-to-end coverage, secure deployment, or successful fresh database setup. See [Release readiness](docs/release-readiness.md) for the remaining integration checks.

## Project layout

| Path | Purpose |
| --- | --- |
| `src/routes/` | File-based routes, role-specific portals and API endpoints |
| `src/components/` | Shared UI, messaging, files and portal components |
| `src/features/` | Feature-specific dashboards and data access |
| `src/lib/` | Server integrations, authentication and business logic |
| `supabase/migrations/` | Versioned database changes |
| `scripts/` | Staff account and web-push key setup utilities |
| `tests/` | Focused unit tests |

## Maintainers and contributing

See [MAINTAINERS.md](MAINTAINERS.md) for repository responsibilities, [CONTRIBUTING.md](CONTRIBUTING.md) for changes and [SECURITY.md](SECURITY.md) for responsible vulnerability reporting.

## Licensing and status

Source code is publicly visible. A project-wide open-source licence has not yet been selected. Do not interpret public visibility as permission to reuse or redistribute the code beyond applicable rights. The maintainers will update this section if a licence is adopted.

This is an actively developed application. Public usage metrics, a packaged release and reproducible clean-database installation have not been established in this repository.
