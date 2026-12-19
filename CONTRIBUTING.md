# Contributing

Thank you for helping improve the project. A project-wide open-source licence has not yet been adopted; confirm applicable permissions with the maintainers before reusing or redistributing the code.

## Propose a change

1. Search existing issues and pull requests.
2. Open an issue describing a reproducible bug or a proposed change. Use fictional data in examples.
3. For larger changes, agree the scope with a maintainer before implementation.
4. Create a focused branch, use clear commit messages, and keep unrelated changes separate.
5. Run relevant checks using the development instructions in [README.md](README.md). Explain any failures or checks you could not run.
6. Open a pull request with a summary, validation evidence, and any migration, accessibility, privacy or deployment implications.

## Development expectations

- Keep UI and server responsibilities separate, following the existing directory conventions.
- Keep authorization on the server. Never trust role or account identifiers supplied by a browser alone.
- Do not edit generated route files by hand. See [route conventions](src/routes/README.md).
- Validate changes using isolated credentials, synthetic records and sandbox integrations.
- Never commit environment files, tokens, staff passwords, private documents or real client contact data.
- Add or update tests when changing reusable business rules; run targeted tests even when a full integration environment is unavailable.
- Document changes to database migrations and their rollback/recovery plan. Do not run migrations on a live system as part of contribution testing.

Maintainership and merge decisions are based on the project's requirements and real review evidence, not the number of contributions.
