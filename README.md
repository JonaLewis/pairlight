# Pairlight

A curated marketplace for US companies booking tech and sports speakers for internal team talks on AI,
leadership and upskilling.

- `apps/api`: Hono API on Railway (Node 22, Postgres, zod, Anthropic SDK, Resend)
- `apps/web`: Expo Router app, web first, served on Railway
- `supabase/`: migrations and row-level security tests
- `.railway/railway.ts`: Railway services as code

Start with [docs/SETUP.md](docs/SETUP.md) (accounts, environment variables, one setup script), then
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

```bash
pnpm install
pnpm api:test    # needs Docker
pnpm api:dev
pnpm web:dev
```
