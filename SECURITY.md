# Security

## Reporting a vulnerability

Do not post exploit details, credentials, session tokens, private documents, client records or other sensitive information in public issues.

If GitHub private vulnerability reporting is enabled, use the repository's Security tab. Otherwise, contact a listed maintainer through a trusted private channel to agree a secure reporting method. See [MAINTAINERS.md](MAINTAINERS.md). Provide a concise description, affected version or commit, impact and safe reproduction steps using synthetic data.

Do not probe live customer systems or access records without explicit authorization. Allow time for investigation and coordination before public disclosure.

## Safe configuration

- The Supabase service-role key bypasses row-level security. Keep it server-side and verify server authorization on all affected routes.
- Keep payment, storage, email, push and cron credentials out of source control and browser bundles.
- Use independent development and production projects, credentials, buckets and webhook endpoints.
- Review scheduled jobs and destination URLs before enabling them; configure recipient lists explicitly.
- Rotate any exposed credential and remove unauthorized data through an agreed incident-response process.

## Support status

The active development branch is `main`. No formal security-support window or audited release has been declared. Security reports will be considered by the maintainers; this file does not certify the software as secure.
