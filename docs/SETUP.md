# Setting up Pairlight

Everything can be done from the command line. You need accounts on Supabase, Railway, GitHub, Anthropic and
Resend, and these tools: `supabase`, `railway`, `gh`, `jq`, `pnpm` (9), Node 22 and Docker (for tests).

```bash
brew install supabase/tap/supabase railway gh jq pnpm   # macOS; see each tool's docs elsewhere
```

## 1. Sign in and create the projects

```bash
supabase login
railway login
gh auth login

# Supabase project (US East, near Railway). Pick and save a strong database password.
supabase orgs list
supabase projects create pairlight --org-id <org-id> --region us-east-1 --db-password '<password>'

# Railway project, then link this folder to it
railway init --name pairlight
```

## 2. Run the setup script

From the repo root:

```bash
./scripts/setup.sh
```

It asks for a few values and wires everything together:

1. Links Supabase and pushes the database schema (`supabase/migrations`).
2. Reads the publishable key, and asks you to paste the Transaction pooler connection string
   (Supabase dashboard → **Connect** → **Transaction pooler**).
3. Creates the Railway `api` and `web` services from `.railway/railway.ts` and gives each a public domain.
4. Asks for your Anthropic and Resend keys (hidden prompts; press Enter to skip and re-run later).
5. Sets every Railway variable listed below.
6. Points Supabase Auth at the web URL and sends sign-in emails through Resend. This step asks for a
   Supabase access token (supabase.com/dashboard/account/tokens → **Generate new token**).
7. Saves the CI secrets in GitHub, and writes local `apps/api/.env` and `apps/web/.env` (gitignored).

It is safe to re-run. Nothing secret is committed.

## 3. Make yourself an admin

Sign in on the web app once, then in the Supabase SQL editor:

```sql
update profiles set role = 'admin' where email = 'you@example.com';
```

The **Admin** tab appears in the nav. From there, invite seed speakers and review applications.

## Environment variables

### Railway `api` service (secrets live only here)

| Variable | Where it comes from | Secret |
|---|---|---|
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` | no |
| `DATABASE_URL` | Supabase → Connect → Transaction pooler (port 6543), with your DB password | **yes** |
| `ANTHROPIC_API_KEY` | console.anthropic.com → API Keys. Without it, search uses plain keyword filters | **yes** |
| `RESEND_API_KEY` | resend.com → API Keys. Without it, emails are logged, not sent | **yes** |
| `EMAIL_FROM` | A sender on a domain you verified in Resend, e.g. `Pairlight <hello@pairlight.co>` | no |
| `APP_URL` | The web service's public URL, used for links in emails | no |
| `CORS_ORIGINS` | Comma-separated origins allowed to call the API (web URL, plus localhost for dev) | no |
| `BRIEF_MODEL`, `MATCH_MODEL` | Optional. Defaults `claude-haiku-5-5` and `claude-sonnet-5-5` | no |
| `JOBS` | Optional. `on` (default) runs request expiry and reference reminders in-process | no |
| `SENTRY_DSN` | Optional. sentry.io → project → Client Keys | no |

### Railway `web` service (public, baked into the bundle at build time)

| Variable | Where it comes from |
|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | Same as `SUPABASE_URL` |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase → Project Settings → API Keys → publishable key (`sb_publishable_…`) |
| `EXPO_PUBLIC_API_URL` | The api service's public URL |

### GitHub (Settings → Secrets and variables → Actions)

| Name | Kind | Used for |
|---|---|---|
| `SUPABASE_ACCESS_TOKEN` | secret | CI applies new migrations after each merge to `main` |
| `SUPABASE_DB_PASSWORD` | secret | same |
| `SUPABASE_PROJECT_REF` | variable | same |

### Resend

Resend sends Pairlight's email: reference requests, booking requests with calendar invites, and (through
Supabase Auth's SMTP setting) sign-in links. Sign up at resend.com, add your domain under **Domains**, add
the DNS records it shows, and create an API key. Until the domain is verified, leave the key empty.

### Google sign-in (optional)

Email magic links work out of the box. For "Continue with Google", create an OAuth client in Google Cloud
(Web application, redirect URI `https://<project-ref>.supabase.co/auth/v1/callback`) and add it under
Supabase → Authentication → Sign In / Providers → Google.

## Local development

```bash
pnpm install
pnpm api:dev     # http://localhost:8080 (reads apps/api/.env)
pnpm web:dev     # http://localhost:8081 (reads apps/web/.env)
pnpm api:test    # throwaway Postgres in Docker on :54329, migrations, RLS checks, then API tests
```

Locally the API points at the live Supabase database. With `RESEND_API_KEY` empty, emails are printed
instead of sent.

## Deploys

Railway deploys both services from `main` once CI passes. CI also runs `supabase db push` on `main`. The two
can finish in either order, so keep each migration compatible with the API version already running.
