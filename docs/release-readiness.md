# Release readiness

This checklist records work that should be verified before describing the application as a reusable release. It is not a claim that future checks have passed.

## Before a first public release

- [ ] Decide and document licensing with approval from all relevant rights holders, including third-party components and assets.
- [ ] Review the repository and Git history for sensitive credentials, personal information, proprietary data and unauthorised assets.
- [ ] Supply a reviewed base database schema and synthetic seed data; verify migrations on a fresh isolated instance.
- [ ] Ensure deployment-specific fallback recipients and URLs are replaced with safe, explicit configuration.
- [ ] Verify dependency installation, lint, build and focused unit tests on the supported Node runtime.
- [ ] Test staff, writer, client and partner access boundaries; ensure unauthorized requests fail.
- [ ] Validate assignment lifecycle, document access, messaging, payment and reminder flows with fictional records and sandbox providers.
- [ ] Document configuration, backup/recovery and any breaking changes.
- [ ] Record actual validation results and known limitations, then create a version tag and release notes when ready.

## Initial validation

The 15 focused dependency-free utility tests passed in a local Node.js 24 run. The first Node.js 22 GitHub Actions check failed at `npm ci` because the existing lockfile was missing `lru-cache@11.6.3`; lint and build were not reached. Repair the lockfile through npm, review the resulting dependency changes, then rerun CI. Unit tests run independently of dependency installation so their result does not conceal an install failure.

## Continued maintenance

Use pull requests and issues for authentic development and review. Track actual defects and requests, and publish release notes for meaningful changes. Document real adoption with verifiable non-confidential evidence when it exists. Do not claim downloads, users, customers, tests, or community support without evidence.
