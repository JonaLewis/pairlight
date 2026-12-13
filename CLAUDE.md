# Pairlight

Layout and commands: see README.md. Architecture: docs/ARCHITECTURE.md. Setup and env vars: docs/SETUP.md.

## Rules

- All app data goes through `apps/api`. The web app uses Supabase for auth only; don't add supabase-js
  queries for data.
- Every new table gets RLS enabled in its migration, and a check in `supabase/tests/rls.sql`. Private
  fields go in a table with no policies.
- Never expose a speaker's contact email or phone outside admin routes and the speaker's own view.
- Business rules go in `apps/api/src/domain/*`; routes only parse with zod and call the domain.
- Migrations are append-only (`supabase/migrations/<timestamp>_<name>.sql`) and must stay compatible with
  the API version already deployed.
- Tests: `pnpm api:test` (Docker Postgres on :54329). Web: `pnpm --filter web typecheck && pnpm --filter web lint`.
- Work on a branch and open a PR; CI must pass. Railway deploys `main`.
