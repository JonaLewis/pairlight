#!/usr/bin/env bash
# One-time setup of Supabase, Railway and GitHub for Pairlight, from the command line.
#
# Before running: `supabase login`, `railway login`, `gh auth login`, and create the Supabase project
# (docs/SETUP.md, step 1). Run from the repo root:   ./scripts/setup.sh
#
# Safe to re-run: every step overwrites the same settings. Secrets are typed at hidden prompts and go
# straight to Railway / Supabase / GitHub; nothing is written to disk except gitignored .env files.
set -euo pipefail
cd "$(dirname "$0")/.."

say()  { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
ask()  { local v; read -r -p "$1 " v; printf '%s' "$v"; }
secret() { local v; read -r -s -p "$1 " v; echo >&2; printf '%s' "$v"; }
need() { command -v "$1" >/dev/null || { echo "Missing '$1'. Install it first (docs/SETUP.md)."; exit 1; }; }

need supabase; need railway; need gh; need jq; need pnpm; need curl

# ---------------------------------------------------------------------------------------------------------
say "Supabase project"
supabase projects list
REF=${SUPABASE_PROJECT_REF:-$(ask "Project reference id for pairlight (the REFERENCE ID column):")}
DB_PASSWORD=${SUPABASE_DB_PASSWORD:-$(secret "Database password you chose when creating the project:")}
SUPABASE_URL="https://$REF.supabase.co"

say "Linking and pushing the database schema (supabase/migrations)"
supabase link --project-ref "$REF" --password "$DB_PASSWORD"
supabase db push --linked --password "$DB_PASSWORD" --yes

say "Reading the publishable key"
KEYS=$(supabase projects api-keys --project-ref "$REF" -o json)
PUBLISHABLE_KEY=$(echo "$KEYS" | jq -r '[.[] | select(.type == "publishable")][0].api_key // empty')
[ -n "$PUBLISHABLE_KEY" ] || PUBLISHABLE_KEY=$(echo "$KEYS" | jq -r '[.[] | select(.name == "anon")][0].api_key')

echo
echo "Database connection string: in the Supabase dashboard open Connect → Transaction pooler, and copy the URI"
echo "(it looks like postgresql://postgres.$REF:[YOUR-PASSWORD]@aws-0-us-east-1.pooler.supabase.com:6543/postgres)."
POOLER=$(ask "Paste it here (the [YOUR-PASSWORD] part is filled in for you):")
DATABASE_URL=${POOLER//\[YOUR-PASSWORD\]/$DB_PASSWORD}

# ---------------------------------------------------------------------------------------------------------
say "Railway: services from .railway/railway.ts"
pnpm install --silent
railway status >/dev/null 2>&1 || railway link
railway config apply

say "Railway: public domains"
railway domain --service api || true
railway domain --service web || true
API_DOMAIN=$(railway variables --service api --kv | sed -n 's/^RAILWAY_PUBLIC_DOMAIN=//p')
WEB_DOMAIN=$(railway variables --service web --kv | sed -n 's/^RAILWAY_PUBLIC_DOMAIN=//p')
[ -n "$API_DOMAIN" ] || API_DOMAIN=$(ask "api domain (Railway → api → Settings → Networking, without https://):")
[ -n "$WEB_DOMAIN" ] || WEB_DOMAIN=$(ask "web domain (Railway → web → Settings → Networking, without https://):")
API_URL="https://$API_DOMAIN"
WEB_URL="https://$WEB_DOMAIN"

say "Keys (press Enter to skip any; re-run this script later to add them)"
ANTHROPIC_API_KEY=$(secret "Anthropic API key (console.anthropic.com → API Keys):")
RESEND_API_KEY=$(secret "Resend API key (resend.com → API Keys):")
EMAIL_FROM=""
if [ -n "$RESEND_API_KEY" ]; then
  EMAIL_FROM=$(ask "Sender, on the domain you verified in Resend (e.g. Pairlight <hello@yourdomain.com>):")
fi

say "Railway: api variables"
API_VARS=(--set "SUPABASE_URL=$SUPABASE_URL" --set "DATABASE_URL=$DATABASE_URL" --set "APP_URL=$WEB_URL"
          --set "CORS_ORIGINS=$WEB_URL,http://localhost:8081")
[ -n "$ANTHROPIC_API_KEY" ] && API_VARS+=(--set "ANTHROPIC_API_KEY=$ANTHROPIC_API_KEY")
[ -n "$RESEND_API_KEY" ] && API_VARS+=(--set "RESEND_API_KEY=$RESEND_API_KEY" --set "EMAIL_FROM=$EMAIL_FROM")
railway variables --service api --skip-deploys "${API_VARS[@]}"

say "Railway: web variables (public, baked into the web build)"
railway variables --service web --skip-deploys \
  --set "EXPO_PUBLIC_SUPABASE_URL=$SUPABASE_URL" \
  --set "EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$PUBLISHABLE_KEY" \
  --set "EXPO_PUBLIC_API_URL=$API_URL"

# ---------------------------------------------------------------------------------------------------------
say "Supabase Auth: redirect URLs and email sender"
echo "Needs a personal access token: supabase.com/dashboard/account/tokens → Generate new token."
SUPABASE_ACCESS_TOKEN=${SUPABASE_ACCESS_TOKEN:-$(secret "Supabase access token:")}
AUTH_CONFIG=$(jq -n --arg site "$WEB_URL" --arg allow "$WEB_URL/**,http://localhost:8081/**" \
  '{site_url: $site, uri_allow_list: $allow, external_email_enabled: true, mailer_otp_exp: 3600}')
if [ -n "$RESEND_API_KEY" ]; then
  # Sign-in emails through Resend too (Supabase's built-in sender only allows a few emails an hour).
  SENDER_ADDR=$(echo "$EMAIL_FROM" | sed -n 's/.*<\(.*\)>.*/\1/p'); SENDER_ADDR=${SENDER_ADDR:-$EMAIL_FROM}
  AUTH_CONFIG=$(echo "$AUTH_CONFIG" | jq --arg pass "$RESEND_API_KEY" --arg addr "$SENDER_ADDR" \
    '. + {smtp_host: "smtp.resend.com", smtp_port: "465", smtp_user: "resend", smtp_pass: $pass,
          smtp_admin_email: $addr, smtp_sender_name: "Pairlight", rate_limit_email_sent: 100}')
fi
curl -fsS -X PATCH "https://api.supabase.com/v1/projects/$REF/config/auth" \
  -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" -H "Content-Type: application/json" \
  -d "$AUTH_CONFIG" >/dev/null && echo "Auth settings updated."

# ---------------------------------------------------------------------------------------------------------
say "GitHub: secrets for CI (it applies new migrations to Supabase after each merge to main)"
gh secret set SUPABASE_ACCESS_TOKEN --body "$SUPABASE_ACCESS_TOKEN"
gh secret set SUPABASE_DB_PASSWORD --body "$DB_PASSWORD"
gh variable set SUPABASE_PROJECT_REF --body "$REF"

# ---------------------------------------------------------------------------------------------------------
say "Local .env files (gitignored)"
cat > apps/api/.env <<EOF
SUPABASE_URL=$SUPABASE_URL
DATABASE_URL=$DATABASE_URL
ANTHROPIC_API_KEY=$ANTHROPIC_API_KEY
RESEND_API_KEY=
EMAIL=on
APP_URL=http://localhost:8081
CORS_ORIGINS=http://localhost:8081
JOBS=off
EOF
cat > apps/web/.env <<EOF
EXPO_PUBLIC_SUPABASE_URL=$SUPABASE_URL
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$PUBLISHABLE_KEY
EXPO_PUBLIC_API_URL=http://localhost:8080
EOF
echo "Wrote apps/api/.env and apps/web/.env (local emails are printed, not sent)."

say "Done"
cat <<EOF
Web: $WEB_URL
API: $API_URL/health

Railway deploys both services from main after CI passes. Make yourself an admin once you've signed in:
  psql "\$(grep ^DATABASE_URL= apps/api/.env | cut -d= -f2-)" -c "update profiles set role = 'admin' where email = 'you@example.com'"
(or run that SQL in the Supabase SQL editor).
EOF
