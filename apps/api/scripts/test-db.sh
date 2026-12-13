#!/usr/bin/env bash
# Fresh throwaway Postgres 17 for tests (never the live database), with every migration applied,
# then the row-level security checks in supabase/tests/rls.sql.
set -euo pipefail
cd "$(dirname "$0")/../../.."
NAME=pairlight-testdb PORT=54329

docker rm -f "$NAME" >/dev/null 2>&1 || true
docker run -d --name "$NAME" -e POSTGRES_PASSWORD=test -p "$PORT:5432" postgres:17-alpine >/dev/null
until docker exec "$NAME" pg_isready -U postgres >/dev/null 2>&1; do sleep 0.3; done
sleep 1
for f in apps/api/test/auth-stub.sql supabase/migrations/*.sql; do
  docker exec -i "$NAME" psql -q -v ON_ERROR_STOP=1 -U postgres -1 < "$f"
done
docker exec -i "$NAME" psql -q -v ON_ERROR_STOP=1 -U postgres < supabase/tests/rls.sql
echo "test db ready on localhost:$PORT"
