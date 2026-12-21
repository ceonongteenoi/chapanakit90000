import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const core = read("../supabase/migrations/20261129150434_v67_core_schema_and_rls.sql");
const app = read("../supabase/migrations/20261217074639_tighten_application_read_to_admin_and_scoped_registrar_20261217.sql");
const ledger = read("../supabase/migrations/20261201042513_v70_sync_operations_ledger.sql");
const ledgerDeny = read("../supabase/migrations/20261201045613_v70_sync_client_deny_and_donation_fund_index.sql");
const reset = read("../supabase/migrations/20261208030018_backup_and_reset_test_records_20261208.sql");
const storage = read("../supabase/migrations/20261128042701_shared_auth_role_based_kv.sql");
const memberFunds = read("../supabase/migrations/20261201011426_v70_scope_payments_claims_member_funds_and_levy_items.sql");
const report = read("../docs/V10320-rls-policy-database-authorization-audit.md");

test("core source enables RLS and pins private auth helper search_path", () => {
  assert.match(core, /alter table public\.v67_applications enable row level security/i);
  assert.match(core, /security definer set search_path=''/i);
  assert.match(core, /where p\.user_id=\(select auth\.uid\(\)\) and p\.is_active=true/i);
});

test("latest application policy explicitly replaces broad legacy SELECT policy", () => {
  assert.match(app, /drop policy if exists v67_applications_read/i);
  assert.match(app, /private\.v67_profile_role\(\) = 'admin'/i);
  assert.match(app, /private\.v67_profile_role\(\) = 'registrar'/i);
  assert.match(app, /private\.v67_has_permission\('applications\.read'::text\)/i);
  assert.match(app, /tambon_id = private\.v67_profile_tambon\(\)/i);
  assert.doesNotMatch(app, /'executive'|'auditor'/i);
});

test("sync operation ledger is not directly granted to browser roles", () => {
  assert.match(ledger, /alter table public\.v70_sync_operations enable row level security/i);
  assert.match(ledger, /revoke all on table public\.v70_sync_operations from anon, authenticated/i);
  assert.match(ledger, /grant all on table public\.v70_sync_operations to service_role/i);
  assert.match(ledgerDeny, /using \(false\)\s+with check \(false\)/i);
});

test("legacy Storage policies are a separate role-based boundary", () => {
  assert.match(storage, /create policy docs_read on storage\.objects/i);
  assert.match(storage, /bucket_id = 'docs'/i);
  assert.match(report, /Storage object authorization/i);
  assert.match(report, /do not bind an object path/i);
});

test("member-fund writes include member and fund scope predicates", () => {
  assert.match(memberFunds, /v67_member_funds_insert/i);
  assert.match(memberFunds, /m\.tambon_id = private\.v67_profile_tambon\(\)/i);
  assert.match(memberFunds, /f\.id = v67_member_funds\.fund_id/i);
});

test("destructive reset migration is called out and not silently treated as safe", () => {
  assert.match(reset, /delete from public\.v67_payments/i);
  assert.match(reset, /delete from public\.v67_applications/i);
  assert.match(reset, /delete from public\.v67_members/i);
  assert.match(report, /Dangerous historical reset migration/i);
  assert.match(report, /Never re-run this file against live data/i);
});

test("report distinguishes repository evidence from live Production state", () => {
  assert.match(report, /No live Supabase catalog query/i);
  assert.match(report, /does not establish whether it has already been applied/i);
  assert.match(report, /No migration was applied/i);
});
