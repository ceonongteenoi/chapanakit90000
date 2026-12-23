import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");
const [migration, workflow, core] = await Promise.all([
  read("supabase/migrations/20261223150000_v10367_document_fund_scope.sql"),
  read(".github/workflows/v101-postgres-rls-runtime.yml"),
  read("supabase/migrations/20261129150434_v67_core_schema_and_rls.sql"),
]);

test("document scope resolves only from canonical claim, application-fund, or single active member-fund parents", () => {
  assert.match(migration, /join public\.v67_claims c on c\.id = d\.claim_id[\s\S]*c\.fund_id/);
  assert.match(migration, /join public\.v67_application_funds af on af\.application_id = d\.application_id/);
  assert.match(migration, /count\(mf\.fund_id\) as fund_count/);
  assert.match(migration, /fund_count = 1/);
  assert.match(migration, /ambiguous_member_funds/);
  assert.doesNotMatch(migration, /tambon_id\s*=\s*.*fund_id|storage_path.*fund_code|split_part\(.*storage_path/i);
});

test("scoped Storage reads require one exact metadata match while Admin/Auditor retain remediation access", () => {
  assert.match(migration, /d\.storage_bucket = p_bucket and d\.storage_path = p_path/);
  assert.match(migration, /if v_count <> 1 then\s+return false/);
  assert.match(migration, /private\.v67_storage_document_read_access\(bucket_id,name\)/);
  assert.ok(migration.includes('Preserve the existing global Admin/Auditor review path'));
  assert.ok(migration.indexOf("private.v67_profile_role() in ('admin','auditor')") < migration.indexOf("select count(*) into v_count"));
});

test("Treasurer document visibility requires a linked fund and existing assignment predicate", () => {
  assert.match(migration, /private\.v67_treasurer_has_fund_access\(/);
  assert.match(migration, /df\.document_id = v_doc\.id/);
  assert.match(migration, /create or replace function private\.v67_document_has_fund_access/);
  assert.match(migration, /security definer[\s\S]*from private\.v67_document_funds/);
  assert.match(migration, /private\.v67_document_has_fund_access\(v67_documents\.id\)/);
  assert.match(migration, /v67_application_funds_refresh_document_links/);
  assert.match(migration, /v67_member_funds_refresh_document_links/);
  assert.match(migration, /v67_claims_refresh_document_links/);
});

test("document links and mapping issues are private, RLS enabled, and inaccessible to browser roles", () => {
  assert.match(migration, /create table if not exists private\.v67_document_funds/);
  assert.match(migration, /create table if not exists private\.v67_document_fund_issues/);
  assert.match(migration, /revoke all on private\.v67_document_funds, private\.v67_document_fund_issues[\s\S]*from public, anon, authenticated/);
  assert.match(migration, /alter table private\.v67_document_funds enable row level security/);
  assert.match(migration, /alter table private\.v67_document_fund_issues enable row level security/);
  assert.match(migration, /on public\.v67_documents\s+for each row execute function private\.v67_refresh_document_fund_links/);
});

test("existing document parent constraint remains one parent per document", () => {
  assert.match(core, /check \(num_nonnulls\(member_id,application_id,claim_id\)=1\)/);
});
