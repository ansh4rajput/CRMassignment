# Payment-gated secure PDF delivery — automatic 30% whole-page preview

Based on `ansh4rajput/CRMassignment` main commit
`4b6a07833821ce573dfd326b26a98ee8cbac59a8`.

## Install and deploy

Use Node.js 24 (the existing Nitro Vercel build targets nodejs24.x). Work on a
feature branch; do not overwrite main until reviewed.

1. Back up any local changes. Extract the changed-files ZIP into the root of
   the existing CRM, allowing replacement of the changed files only.
2. Run `npm ci`, `npm run test:secure-delivery`, `npx tsc --noEmit`, and
   `npm run build`.
3. Apply the SQL migrations to your **staging** Supabase database in this order:
   - `supabase/migrations/20261221130943_secure_chat_deliveries.sql` (only if
     the original secure delivery migration has not already been applied).
   - `supabase/migrations/20261221133458_automatic_secure_delivery_preview.sql`
     (new migration, apply once).
     Apply the necessary migrations to production **before** deploying the new
     application code, otherwise the new metadata column/RPC will be missing.
     Do not rerun the original migration if it has already been applied.
4. Verify that the new `secure-chat-deliveries` bucket is private, has no
   public/CDN exposure, and that the storage restrictive RLS policies and
   service-role-only table/function grants are present.
5. Deploy using the existing Vercel pipeline. No new environment variables
   are needed. Existing Supabase service-role credentials remain server-only.

## Staff workflow

1. Open an assignment, then its **Chat** tab (admin-client chat).
2. Press **Secure delivery** above the message box, not the normal paperclip.
3. Choose the final PDF from the computer. It uploads directly into a private
   staging path, then the backend reads and counts the pages.
4. The server automatically calculates the first 30% of the PDF. There is no
   manual page selection. The staff dialog shows which portion will be visible.
   A 10-page PDF shows 3 complete pages; a 7-page PDF shows 2 complete pages.
   Counts are rounded down: a one-, two-, or three-page PDF has no preview
   before approval. A 100-page PDF shows pages 1–30. No partial page is rendered.
5. Leave payment unchecked for unpaid or tick **Payment received** if verified.
   Optionally tick **Unlock full PDF now** if payment is paid.
6. Send. The new delivery card appears in the normal conversation and the
   client receives the standard chat notification.
7. Later, choose **Mark paid**, then **Unlock full PDF** on the delivery
   card. Marking unpaid automatically locks the original. **Lock full PDF**
   locks the original without changing payment status.

Payment status is manually verified for each delivery; it does not modify the
CRM's financial ledger or reconcile Cashfree/online payments automatically.

## Client workflow

The client sees the document name, page count, payment status, and a
**Preview pages** button. The medium-sized responsive dialog displays numbered
page tiles, green available-page icons and lock icons for unavailable pages.
The client can navigate using the page tiles or Previous and Next; selecting a
locked page displays a placeholder, never its content. Available pages are
server-generated JPEGs with the watermark **ASSESSMENT COMPANY 3@M**.
**Download full PDF** remains locked until payment and approval are both true.
After approval, the client can view or download the original, unchanged PDF.
The client portal's existing polling refreshes the card after staff changes the
status.

## Security design

- The protected bucket is separate from the existing `assignment-files` bucket
  and R2. Original files are never inserted into the existing `files` or
  `message_files` tables, so the normal staff/client/writer file URLs cannot
  access them.
- Staff-only signed staging uploads are scoped to the authenticated staff ID and
  assignment. The original is copied to a new immutable private key; no signed
  upload URL targets the final object.
- PDF.js parses the uploaded PDF on the server, verifies page count and
  computes floor(page count × 30 / 100). It renders only permitted complete
  pages, with the watermark baked into the JPEG pixels. Images do not embed
  the source PDF or hidden pages. The existing database RPC independently
  derives candidate page indexes using the earlier rounded-up calculation;
  current server metadata and preview authorization intersect these indexes
  with the rounded-down whole-page cap. The send RPC accepts no page list,
  and the renderer never generates the extra fractional-page image.
- An additive migration preserves historical manually selected previews.
  Current preview authorization restricts even legacy pages to existing preview
  images within the first 30% of complete pages; older manual selections may
  therefore show fewer pages. Previously stored images retain their original
  watermark. Resend the PDF to regenerate branded previews and delete the old
  chat message if appropriate. Already saved pixels cannot be recalled.
- Server functions enforce the CRM's existing staff session, or require the
  client's valid portal token and assignment ownership. They also require an
  existing non-deleted staff message. Writer/partner links cannot use the
  delivery endpoints. The message is initially hidden from writers.
- Original view and download signing checks paid AND approved on every client request.
  Marking unpaid clears approval. Approving only changes approval and requires
  paid=true in the database update; a stale UI cannot re-mark payment paid.
- Database constraints reject approved+unpaid state. The message and delivery
  metadata are inserted in one transaction using a service-role-only invoker
  function. Direct anon/authenticated access to metadata and protected storage
  objects is denied, even alongside permissive older storage policies.
- Client RPCs return metadata and scoped, short-lived signed URLs only.
  Preview URLs expire in 120 seconds, original view/download URLs in 60 seconds. Cache
  control for delivery objects is zero. No signed original URL is issued
  before payment and approval.
- Revocation prevents new original URLs; an already-issued signed URL can
  remain usable until its 60-second expiry. A previously downloaded file cannot
  be recalled. Preview pixels can still be saved, copied, OCR'd or captured
  with screenshots; the visible watermark deters redistribution, not DRM.
- This protects newly uploaded secure PDF deliveries only. Do not separately
  share the same file through the normal paperclip, Files tab, external URL or
  other workflow. A document previously shared with a customer cannot be made
  confidential retroactively.
- PDF limits: 20 MB, 200 pages (up to 60 automatic preview images). Convert
  Word or PowerPoint documents to PDF before sending securely. Other file
  formats do not have a universal page-based 30% preview. The feature deliberately
  keeps ordinary attachments unchanged. Files from the existing library must
  be selected from the computer as a new secure upload.
- A closed browser or an interrupted upload can leave private staged objects;
  arrange periodic lifecycle cleanup for stale `staging/` objects older than
  the signed-upload lifetime (2 hours). If a message is soft-deleted, objects
  remain private; the endpoint refuses new URLs for it. Review retention
  requirements before deleting archived or orphaned objects.

## Validation

Automated tests (`npm run test:secure-delivery`) verify the paid/approved truth
table, automatic 30% arithmetic for every supported page count, page access
bounds, actual whole-page raster rendering,
watermarks, original bytes unchanged, a one-page PDF with no preview, invalid PDF rejection,
the actual migration on an isolated PostgreSQL engine with mock pre-existing
tables, restrictive storage policies, direct table/function permission denial,
atomic message insertion, the upgrade from manual to automatic policy, database candidate page-index enforcement, and approved/payment database constraints.

Before relying on a deployment, run this staging integration checklist with different real
test accounts (nothing here requires real student work):

- Staff: send a six-page PDF with payment unpaid. The dialog must not show
  a page selector.
- Correct client: preview exactly page 1, with pages 2–6 locked; attempt
  direct RPC calls for pages 2–6 and confirm rejection. Inspect network traffic
  for no original URL and verify no image URL is issued for locked pages.
- Send a one-page PDF, then a 10-page PDF. Confirm the single-page PDF is fully locked
  and the first 3 complete pages of the ten-page PDF are visible.
- Send a previously supported 200-page test PDF and check upload duration,
  resource use, and page navigation in staging before production rollout.
- Correct client: try original RPC when unpaid and when marked paid but not
  approved; both must fail. Attempt staff prepare/send/status RPC without staff
  session and verify all fail.
- Different client: use its valid portal token with the other assignment/message
  IDs; both preview and download RPCs must reject it, even after payment.
- Writer or partner: try their portal token; verify rejection.
- Admin: mark paid, approve, verify client can view and download the unchanged PDF;
  compare SHA-256 with the uploaded PDF. Revoke and confirm new requests fail.
- Delete a secure delivery message; verify new preview/download requests fail.
- Check ordinary chat attachments, file listing, read receipts, email and push
  behavior, and mobile dialog controls have not regressed.
- Confirm Vercel deployment includes PDF.js worker, fonts, CMaps, Wasm and
  native canvas shared library. The Nitro trace config packages these assets.
- Run Supabase security advisors and review existing Storage policies before
  production rollout. Do not expose service role credentials in browser code.

Local tests verify the code and an isolated migration environment. Verify the actual
production database and authenticated admin/client workflow separately.
