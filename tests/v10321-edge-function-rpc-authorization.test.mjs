import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const sync = read("../supabase/functions/v70-sync/index.ts");
const appRead = read("../supabase/functions/application-read/handler.ts");
const portal = read("../supabase/functions/member-portal/index.ts");
const correction = read("../supabase/migrations/20261220120000_v10160_nonforgeable_member_fund_correction.sql");
const correctionV2 = read("../supabase/migrations/20261220133000_v10163_admin_correction_idempotency.sql");
const revokeLegacy = read("../supabase/migrations/20261220150000_v10165_revoke_legacy_admin_correction_service_role.sql");
const lockout = read("../supabase/source-only-migrations/20261217100000_member_portal_atomic_lockout.sql");
const ipLimit = read("../supabase/source-only-migrations/20261217120000_member_portal_ip_rate_limit.sql");
const report = read("../docs/V10321-edge-function-rpc-authorization-audit.md");

test("v70-sync authenticates verified user and uses caller JWT for business DML", () => {
  assert.match(sync, /admin\.auth\.getUser\(token\)/);
  assert.match(sync, /profile\.is_active !== true/);
  assert.match(sync, /Authorization: "Bearer " \+ token/);
  assert.match(sync, /userDb\.from\(table\)\.insert/);
  assert.match(sync, /userDb\.from\(table\)\.update/);
  assert.match(sync, /deleteAllowed: false/);
});

test("v70-sync source still exposes generic application insert/update allowlist", () => {
  assert.match(sync, /application:\s*\{/);
  assert.match(sync, /table: "v67_applications"/);
  assert.match(sync, /insert: \[[^\]]*"applicant_data"[^\]]*\]/);
  assert.match(sync, /update: \[[^\]]*"applicant_data"[^\]]*\]/);
  assert.match(report, /generic application CRUD path/i);
});

test("application-read uses caller JWT and keeps raw application payload out of projection", () => {
  assert.match(appRead, /clientFactory\(url, publicKey, \{/);\n  assert.match(appRead, /global: \{ headers: \{ Authorization: `Bearer \\${token}` \} \}/);
  assert.match(appRead, /Authorization: `Bearer \$\{token\}`/);
  assert.match(appRead, /DETAIL_READ_ROLES = new Set\(\["admin", "registrar"\]\)/);
  assert.match(appRead, /hasApplicationReadPermission\(profile\)/);
  assert.match(appRead, /SUMMARY_ONLY_ROLES\.has\(profile\.app_role\)/);
  assert.doesNotMatch(appRead, /select\([^\n]*applicant_data/);
});

test("member portal uses service-role client and has explicit staff role branch", () => {
  assert.match(portal, /SUPABASE_SERVICE_ROLE_KEY/);
  assert.match(portal, /clientFactory\(url,serviceKey/);
  assert.match(portal, /db\.auth\.getUser\(accessToken\)/);
  assert.match(portal, /!\["admin","registrar"\]\.includes\(profile\.app_role\)/);
  assert.match(portal, /query=query\.eq\("tambon_id",profile\.tambon_id\)/);
  assert.match(report, /service_role bypasses RLS/i);
});

test("member portal sessions are hashed, expiring and member-bound", () => {
  assert.match(portal, /token_hash:await sha256Hex\(raw\)/);
  assert.match(portal, /SESSION_HOURS = 12/);
  assert.match(portal, /\.eq\("token_hash",hash\)/);
  assert.match(portal, /\.eq\("member_id",session\.member_id\)/);
});

test("member portal lockout and IP rate limit source remains segregated as source-only", () => {
  assert.match(portal, /v67_member_portal_check_ip_rate_limit/);
  assert.match(portal, /v67_member_portal_record_failed_attempt/);
  assert.match(lockout, /grant execute on function public\.v67_member_portal_record_failed_attempt\(uuid\) to service_role/i);
  assert.match(lockout, /revoke all on function public\.v67_member_portal_record_failed_attempt\(uuid\) from public, anon, authenticated/i);
  assert.match(ipLimit, /grant execute on function public\.v67_member_portal_check_ip_rate_limit/i);
  assert.match(report, /source-only-migrations/i);
});

test("member-fund correction V2 derives actor and uses transaction-bound capability", () => {
  assert.match(correction, /v_actor uuid := auth\.uid\(\)/);
  assert.match(correction, /security definer[\s\S]*set search_path = ''/i);
  assert.match(correction, /transaction_id = pg_current_xact_id\(\)/);
  assert.match(correction, /backend_pid = pg_backend_pid\(\)/);
  assert.match(correctionV2, /v_actor uuid := auth\.uid\(\)/);
  assert.match(correctionV2, /operation_key/i);
  assert.match(revokeLegacy, /revoke all on function public\.v67_admin_correct_member_fund_relationship/i);
  assert.match(report, /V101\.65 revokes the legacy/i);
});

test("audit does not claim deployed state or production validation", () => {
  assert.match(report, /does not establish that these files match currently deployed/i);
  assert.match(report, /No live Supabase query was made/i);
  assert.match(report, /NO-GO for enabling generic application writes/i);
});
