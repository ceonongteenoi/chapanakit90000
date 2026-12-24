import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");
const [migration, sync, appFundMigration, documentMigration] = await Promise.all([
  read("supabase/migrations/20261224100000_v10368_atomic_application_submit.sql"),
  read("supabase/functions/v70-sync/index.ts"),
  read("supabase/migrations/20261223140000_v10366_application_fund_links.sql"),
  read("supabase/migrations/20261223150000_v10367_document_fund_scope.sql"),
]);

test("V103.68 application submission is one database transaction", () => {
  assert.match(migration, /begin;[\s\S]*insert into public\.v67_applications[\s\S]*insert into public\.v67_application_funds[\s\S]*commit;/i);
  assert.match(migration, /security definer[\s\S]*set search_path = ''/i);
  assert.match(migration, /auth\.uid\(\)/);
  assert.match(migration, /private\.v67_application_submit_requests/);
  assert.match(migration, /extensions\.digest[\s\S]*sha256/i);
  assert.match(migration, /for update/);
  assert.match(migration, /if v_saved_result is not null then\s+return v_saved_result/i);
});

test("only active Admin or same-tambon Registrar with create permission may submit", () => {
  assert.match(migration, /p\.is_active = true/);
  assert.match(migration, /v_role not in \('admin','registrar'\)/);
  assert.match(migration, /applications\.create/);
  assert.match(migration, /v_role = 'registrar'[\s\S]*p_tambon_id is distinct from v_profile_tambon/);
});

test("canonical fund IDs are validated and collection-only, central, inactive and cross-tambon funds fail closed", () => {
  assert.match(migration, /f\.accepts_applications is distinct from true/);
  assert.match(migration, /f\.is_central is distinct from false/);
  assert.match(migration, /f\.is_active is distinct from true/);
  assert.match(migration, /f\.tambon_id is distinct from p_tambon_id/);
  assert.match(migration, /count\(distinct x\.fund_id\)/);
  assert.match(migration, /p_applicant_data - 'funds'/);
});

test("RPC is callable by authenticated JWT only and never grants service-role bypass", () => {
  assert.match(migration, /revoke all on function[\s\S]*from public, anon, service_role/i);
  assert.match(migration, /grant execute on function[\s\S]*to authenticated/i);
});

test("current generic sync path is not incorrectly treated as atomic multi-fund submission", () => {
  assert.match(sync, /application: \{/);
  assert.doesNotMatch(sync.match(/application: \{[\s\S]*?deleteAllowed: false,/)[0], /fund_ids|v67_application_funds/);
  assert.match(appFundMigration, /create table if not exists public\.v67_application_funds/);
  assert.match(documentMigration, /private\.v67_refresh_document_fund_links/);
});
