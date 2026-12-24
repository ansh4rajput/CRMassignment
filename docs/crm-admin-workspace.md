# CRM admin workspace: Activity Log, Recycle Bin, Document Versions, Kanban

## Base and safe installation
Built against the reviewed GitHub main revision
`f90d56959e1053515e40e1b7a2418878c2f7dcea` (December 23, 2026).
This is a changed-files package, not a full application. No new dependencies,
environment variables or payment gateway integrations are required.

1. Create a new branch from the latest clean main. Back up the database and both
   storage providers. Test in a separate Supabase staging project first.
2. Extract this archive into the existing CRM root. Keep both previous secure
   delivery migrations, and apply any unapplied prerequisite migrations in order.
3. Open Supabase SQL Editor for STAGING and run the **entire** new SQL migration
   `supabase/migrations/20261223140000_crm_admin_workspace.sql` once.
   It runs in one transaction. If it fails, do not run just a fragment: review the
   exact error and expected schema. On a new database, all existing baseline CRM
   database tables must already exist.
4. Run Node 24, `npm ci`, `npm run test:crm-admin`,
   `npm run test:secure-delivery`, `npx tsc --noEmit` and `npm run build`.
   Restart dev server fully after copying (cached server clients must be reset).
5. Follow the smoke checklist below. Before production, stop staff writes, back
   up production, apply the migration once, deploy this application and resume.
   Do not let the old deployment process deletions after the migration.
6. Keep the existing authenticated `/api/message-purge` cron in vercel.json
   and its server-only CRON_SECRET configured. It now also purges expired recycle
   records and retries physical file cleanup. Verify through Vercel cron logs.
   No new cron schedule or dependency is needed.

## Where the features are
- Admin sidebar: **Activity Log** and **Recycle Bin**, before Settings. They also
  appear under More on mobile. Admin dashboard has a recent audit widget and a
  shortcut to the board, without replacing the existing widgets/filters.
- Assignments: **Table / Board** switch. Both use the same URL filters, search,
  archive visibility, sorting and pagination. Selection and bulk delete are
  retained. Board columns use the existing statuses; each shows the matching
  records on the current page (use the page-size/pagination controls for more).
  Drag/drop or the keyboard/touch-friendly Move to select updates the existing
  assignment status API, timeline, notifications and dashboards. Existing export
  remains the existing all-assignments Excel export.
- Assignment → Files: **Document versions** → Version history. Choose an
  existing document, select Draft/Revised/Final and upload another file. New
  versions start internal; prior bytes, file IDs and permissions stay unchanged.
  Preview, download, make an older version current, or share the exact file using
  the existing file controls. Version ordering is explicit; the counter is
  retained after permanent version deletion. One version is current; if it is
  recycled the newest visible version is displayed as a fallback. Making a file
  current does not change client file visibility or reset writer verification.
  If linking fails after upload, it stays private as a separate ordinary file;
  retry linking in the dialog. Existing secure PDF deliveries remain in their
  protected separate bucket and must still be sent using Secure delivery.

## Activity log
Audit triggers record new changes to assignments (status, deadline, writer,
pricing, priority, progress, word count), clients, files/version fields, secure
delivery paid/approved state and recycle/restore/purge operations.
Logs show before/after allowed fields, staff identity and date; notes are marked
as changed without storing contents. There is no retroactive history backfill,
no chat text, passwords, portal tokens, signed URLs or storage keys in the log.
Authenticated staff can search/filter and export the current result page to CSV.
The app has a single authenticated staff privilege level today; this migration
does not introduce separate super-admin roles. Non-staff/system mutations are
labeled System / portal. Audit actor is propagated from validated staff sessions
on the server, never trusted from the browser.

## Recycle lifecycle
Existing Delete actions for client, assignment and ordinary files now create
an archive root and retain all related records/objects for 30 days. Independent
child deletion is remembered; restoring the parent does not restore a child
that was itself recycled. Restore the parent before its separately recycled
child. Archived records are filtered in normal server queries (including
embedded relations), and guarded against writes. Some old browsers may retain
data/URLs already received; new downloads are denied while recycled. Direct
anon/authenticated writes to affected CRM tables are denied, consistent with
this CRM's server-only custom authentication architecture. Never expose the
service-role secret. Independently examine existing bucket policies and URLs;
previously delivered files/screenshots cannot be recalled.

Permanent deletion is available after an explicit confirmation from authenticated
staff, or automatically in batches after expiration via the existing cron:
- A DB transaction queues storage objects and deletes the records using
  existing FK cascades. If a constraint prevents deletion, the transaction fails
  closed and preserves the archive. It does not force-drop constraints.
- Cleanup retries through the cron; normal R2 and Supabase objects are removed
  only when no remaining file record references the same path. Secure delivery
  originals and stored preview pages are also queued when an assignment/client
  is permanently purged. Stale independent upload-staging objects are outside
  this recycle feature.
- Archived clients/assignments with pending online orders cannot be recycled
  until those orders are resolved. Payment integration itself is unchanged.
- No restores after the 30-day deadline even if cron is temporarily unavailable.
  Database records remain hidden until the cleanup job succeeds. Existing
  signed links can remain usable until their normal short expiration.
- Recycle and restore refresh visibility under transactional table locks;
  use staging with realistic volumes to measure performance, especially if
  thousands of rows already exist. Existing timestamp triggers may update
  timestamps if the schema automatically does so on updates.

## Staging smoke checklist (use throwaway records)
1. Sign in as two different staff members; create an assignment, change its
   deadline, writer and status, unlock/revoke a test PDF. Verify each actor
   and changed field on Activity Log and dashboard.
2. Set every existing assignment filter (search, status, dates, client, writer,
   priority) and switch Table ↔ Board. Verify matching records, page sizes,
   export and selection. Move one card; verify new status in table/detail and
   dashboard. A card can disappear if the selected filter excludes its new status.
3. Upload a draft and add V2 and V3; inspect/download each, mark V1 current,
   share only the intended version. Confirm V2/V3 are not automatically shared
   and original bytes remain unchanged. Test with both storage providers.
4. Recycle a test file on an assignment, then recycle the assignment or client.
   Verify client/writer/partner portals cannot obtain fresh URLs, new messages
   cannot be posted against it, and dashboard/filter counts exclude the records.
   Restore parent, then independently restore the file. Existing chats, secure
   delivery state, file permissions, payments and writer history should remain.
5. On disposable records only, use Delete forever. Verify dependent DB rows,
   cleanup queue and storage behavior; verify unrelated records still exist.
   Verify expired entries are removed by the cron, and check failures in logs.
6. Confirm existing client/writer chats, writer submission/compliance, payment
   reports and portal alerts still work. Run Supabase Security Advisors and
   confirm no new public grants for the four CRM workspace tables.
7. Review database backups and retention policies before production.

## Validation scope
Local source build, type checking and regression tests (including an isolated
PGlite database with representative CRM tables/relationships) are included.
The actual production Supabase schema/foreign keys, R2 settings, and authenticated
browser workflows were not available for live verification in the workspace.
Do not skip the staging smoke checklist. The existing secure delivery tests and
documentation were also updated to match the previously merged whole-page
policy; no PDF renderer or unlock policy is changed here.
