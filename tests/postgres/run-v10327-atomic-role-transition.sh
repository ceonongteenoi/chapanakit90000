#!/usr/bin/env bash
set -euo pipefail
: "\${DATABASE_URL:?DATABASE_URL is required}"
ROOT="$(cd "$(dirname "$0")" && pwd)"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$ROOT/v10327-atomic-role-transition-fixture.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$ROOT/v10327-atomic-role-transition-assertions.sql"

# Fresh synthetic two-Admin race, with two independent database sessions.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
TRUNCATE public.staff_role_audit, public.staff_role_operations, public.staff_profiles RESTART IDENTITY;
INSERT INTO public.staff_profiles (id, app_role, is_active, can_manage_staff) VALUES
('00000000-0000-0000-0000-000000001101','admin',true,true),
('00000000-0000-0000-0000-000000001102','admin',true,true);
SQL
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
(
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -At <<'SQL' >"$TMP/a.out" 2>"$TMP/a.err"
BEGIN;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000001101',true);
SELECT pg_sleep(0.25);
SELECT operation_id FROM public.v10327_transition_staff_role(
 '00000000-0000-0000-0000-000000001102','member',true,'concurrent demotion A','race-key-0001',1
);
COMMIT;
SQL
) &
A=$!
(
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -At <<'SQL' >"$TMP/b.out" 2>"$TMP/b.err"
BEGIN;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000001102',true);
SELECT pg_sleep(0.25);
SELECT operation_id FROM public.v10327_transition_staff_role(
 '00000000-0000-0000-0000-000000001101','member',true,'concurrent demotion B','race-key-0002',1
);
COMMIT;
SQL
) &
B=$!
set +e
wait "$A"; SA=$?
wait "$B"; SB=$?
set -e
if [[ $SA -eq 0 && $SB -eq 0 ]] || [[ $SA -ne 0 && $SB -ne 0 ]]; then
  echo "Expected exactly one concurrent transition to succeed; statuses: $SA/$SB"
  cat "$TMP/a.out" "$TMP/a.err" "$TMP/b.out" "$TMP/b.err"
  exit 1
fi
ADMIN_COUNT="$(psql "$DATABASE_URL" -Atc "SELECT count(*) FROM public.staff_profiles WHERE app_role='admin' AND is_active")"
AUDIT_COUNT="$(psql "$DATABASE_URL" -Atc "SELECT count(*) FROM public.staff_role_audit")"
if [[ "$ADMIN_COUNT" != "1" || "$AUDIT_COUNT" != "1" ]]; then
  echo "Concurrency invariant failed: active admins=$ADMIN_COUNT audit rows=$AUDIT_COUNT"
  exit 1
fi
echo "V103.27 PASS: exactly one concurrent transition committed; one active Admin and one audit row remain."
