import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const migration = await readFile(new URL("supabase/migrations/20261229110000_v10419_audited_application_number_search_rpc.sql", root), "utf8");
const fixture = await readFile(new URL("tests/postgres/v10419-audited-application-number-search.sql", root), "utf8");
const replay = await readFile(new URL("scripts/ci/v10394-full-migration-replay.sh", root), "utf8");
const inventory = await readFile(new URL("tests/v101-migration-replay-safety.test.mjs", root), "utf8");
const inventoryDoc = await readFile(new URL("docs/v101-migration-replay-safety-inventory.md", root), "utf8");

test("search migration only queries application_number and returns a minimal DTO", () => {
  assert.ok(migration.includes("upper(a.application_no) like v_query || '%'"));
  assert.ok(migration.includes("'applicationNo', left(a.application_no, 80)"));
  assert.ok(migration.includes("'id', a.id"));
  assert.ok(migration.includes("'status', a.status"));
  assert.ok(migration.includes("'tambonId', a.tambon_id"));
  assert.ok(migration.includes("'submittedAt', a.submitted_at"));
  assert.ok(migration.includes("'createdAt', a.created_at"));
  const executableSql = migration.split("\n").filter(line => !line.trimStart().startsWith("--")).join("\n");
  for (const forbidden of ["applicant_data", "idc", "phone", "beneficiary", "applicantName", "firstName", "lastName"]) {
    assert.ok(!executableSql.toLowerCase().includes(forbidden.toLowerCase()), "search SQL must not read/return " + forbidden);
  }
});

test("search query, result count and role scope are bounded and fail closed", () => {
  assert.ok(migration.includes("char_length(v_query) < 3"));
  assert.ok(migration.includes("char_length(v_query) > 40"));
  assert.ok(migration.includes("position('%' in v_query)"));
  assert.ok(migration.includes("position('_' in v_query)"));
  assert.ok(migration.includes("v_limit < 1 or v_limit > 20"));
  assert.ok(migration.includes("p.is_active is true"));
  assert.ok(migration.toLowerCase().includes("for share"));
  assert.ok(migration.includes("v_role not in ('admin','registrar')"));
  assert.ok(migration.includes("private.v67_has_permission('applications.read')"));
  assert.ok(migration.includes("a.tambon_id = v_actor_tambon"));
  assert.ok(migration.includes("private.v10419_application_search_audit"));
});

test("RPC privilege boundary is authenticated-only and audit table is private", () => {
  assert.ok(migration.includes("revoke all on function public.v10419_search_applications_by_number(uuid,text,integer)"));
  assert.ok(migration.includes("from public, anon, service_role"));
  assert.ok(migration.includes("to authenticated"));
  assert.ok(migration.includes("revoke all on private.v10419_application_search_audit from public, anon, authenticated, service_role"));
  assert.ok(migration.includes("'allow'"));
  assert.ok(migration.includes("'deny'"));
});

test("disposable PostgreSQL fixture covers scope, permission revocation, PII exclusion and limits", () => {
  for (const phrase of [
    "Admin search should succeed", "Registrar search should succeed",
    "Registrar search escaped current tambon scope", "applications.read=false",
    "Treasurer must be denied", "Inactive profile must be denied",
    "Unknown actor must be denied", "Too-short query must be denied",
    "Wildcard query must be denied", "Limit above 20 must be denied",
    "Search response leaked applicant-level data",
  ]) assert.ok(fixture.includes(phrase), "fixture assertion missing: " + phrase);
});

test("full migration replay and inventory include V104.19 as migration 60", () => {
  assert.ok(replay.includes('-ne 60'));
  assert.ok(replay.includes('v10419-audited-application-number-search.sql'));
  assert.ok(replay.includes('<> 60'));
  assert.ok(inventory.includes("files.length, 60"));
  assert.ok(inventory.includes("20261229110000_v10419_audited_application_number_search_rpc.sql"));
  assert.ok(inventoryDoc.includes("60 SQL migration files"));
});
