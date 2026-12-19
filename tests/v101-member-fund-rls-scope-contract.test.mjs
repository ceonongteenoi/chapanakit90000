import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");
const [core, relationMigration, initialPolicy, readScopeMigration, writeScopeMigration, spec, runtimeSql] = await Promise.all([
  read("supabase/migrations/20261129150434_v67_core_schema_and_rls.sql"),
  read("supabase/migrations/20261129155700_v67_member_relations_and_legacy_meta.sql"),
  read("supabase/migrations/20261129155754_v67_member_funds_policy_tuning.sql"),
  read("supabase/migrations/20261201014533_v70_scope_member_funds_reads_by_tambon.sql"),
  read("supabase/migrations/20261201023222_v70_enforce_fund_and_levy_write_permissions.sql"),
  read("docs/v101-member-fund-rls-scope-contract.md"),
  read("tests/postgres/v101-rls-runtime.sql"),
]);

test("fund schema has one tambon and central flag, without explicit many-tambon mapping", () => {
  assert.match(core, /is_central boolean not null default false/);
  assert.match(core, /tambon_id uuid references public\.v67_tambons\(id\)/);
  assert.doesNotMatch(core, /create table if not exists public\.v67_fund_tambons/);
  assert.match(spec, /no explicit fund-to-many-tambons mapping table/i);
});

test("member-fund relation enforces one lifetime pair and three lifecycle statuses", () => {
  assert.match(relationMigration, /unique \(member_id, fund_id\)/);
  assert.match(relationMigration, /'active','inactive','ended'/);
});

test("initial role-only policies are superseded by later scope migrations", () => {
  assert.match(initialPolicy, /private\.v67_profile_role\(\) in \('admin','treasurer'\)/);
  assert.match(readScopeMigration, /drop policy if exists v67_member_funds_read/);
  assert.match(writeScopeMigration, /drop policy if exists v67_member_funds_insert/);
  assert.match(writeScopeMigration, /drop policy if exists v67_member_funds_update/);
  assert.match(writeScopeMigration, /drop policy if exists v67_member_funds_delete/);
  assert.match(spec, /initial role-only policies[\s\S]*?superseded by later migrations/i);
});

test("final Treasurer read policy checks permission, member tambon, fund tambon and non-central fund", () => {
  assert.match(readScopeMigration, /private\.v67_has_permission\('members\.read'\)/);
  assert.match(readScopeMigration, /m\.tambon_id = private\.v67_profile_tambon\(\)/);
  assert.match(readScopeMigration, /f\.tambon_id = private\.v67_profile_tambon\(\)/);
  assert.match(readScopeMigration, /f\.is_central = false/);
});

test("final Treasurer write policy checks effective permission and both member/fund tambon scope", () => {
  assert.match(writeScopeMigration, /private\.v67_has_permission\('funds\.update'\)/);
  assert.match(writeScopeMigration, /m\.tambon_id = private\.v67_profile_tambon\(\)/);
  assert.match(writeScopeMigration, /f\.tambon_id = private\.v67_profile_tambon\(\)/);
  assert.match(writeScopeMigration, /f\.is_central = false/);
  assert.match(writeScopeMigration, /for update to authenticated[\s\S]*?using \([\s\S]*?with check \(/);
});

test("known gaps remain explicit: mutable identity, inactive fund acceptance, hard delete and missing row audit", () => {
  assert.doesNotMatch(writeScopeMigration, /f\.is_active/);
  assert.match(writeScopeMigration, /create policy v67_member_funds_delete[\s\S]*?for delete to authenticated/);
  assert.doesNotMatch(relationMigration, /create trigger v67_member_funds_audit/);
  for (const phrase of [
    "same-tambon identity reassignment",
    "hard-delete",
    "inactive fund",
    "does not create a row-audit trigger",
  ]) assert.ok(spec.toLowerCase().includes(phrase.toLowerCase()), phrase);
  assert.match(runtimeSql, /KNOWN POLICY GAP: same-tambon member_id reassignment/);
  assert.match(runtimeSql, /KNOWN POLICY GAP: scoped Treasurer can hard-delete/);
  assert.match(runtimeSql, /KNOWN POLICY GAP: scoped Treasurer can link a member to an inactive local fund/);
});

test("remediation contract protects relationship identity, fund lifecycle, and audit history", () => {
  for (const phrase of [
    "column-level",
    "member_id",
    "fund_id",
    "client-settable GUC bypass",
    "Rejoin/reactivation updates the existing row",
    "New relationship INSERT requires an active",
    "can be transitioned to",
    "Revoke table-level `DELETE`",
    "private.v67_audit_row()",
    "auth.uid() = null",
    "Direct PostgREST",
    "rolls back both relationship and audit",
  ]) assert.ok(spec.includes(phrase), phrase);
  assert.match(spec, /inactive fund cannot receive a new relationship or be reactivated/i);
  assert.match(spec, /Authenticated hard delete fails for all ordinary roles/i);
  assert.match(spec, /central-fund operating rule[\s\S]*explicitly approved/i);
});

test("runtime suite exercises positive scope and cross-tambon/central denial", () => {
  assert.match(runtimeSql, /Treasurer must see only same-tambon non-central member-fund links/);
  assert.match(runtimeSql, /Cross-tambon member-fund insert unexpectedly succeeded/);
  assert.match(runtimeSql, /Treasurer central-fund insert unexpectedly succeeded/);
  assert.match(runtimeSql, /Cross-tambon fund reassignment unexpectedly succeeded/);
});

test("four-tambon fixture covers all seven application roles", () => {
  for (const code of ["BAN_LAO", "NONG_BUA", "PA_FAEK", "DON_TAN"]) {
    assert.ok(runtimeSql.includes(code), `missing tambon fixture: ${code}`);
  }
  for (const role of ["admin", "executive", "treasurer", "registrar", "collector", "auditor", "member"]) {
    assert.ok(runtimeSql.includes(`"app_role":"${role}"`), `missing role fixture: ${role}`);
  }
  assert.match(runtimeSql, /NongBua Registrar must see only the NongBua application/);
  assert.match(runtimeSql, /PaFaek Registrar must see only the PaFaek application/);
  assert.match(runtimeSql, /DonTan Registrar must see only the DonTan application/);
  assert.match(runtimeSql, /Collector must not have direct application-row access/);
  assert.match(runtimeSql, /Member must not have direct application-row access/);
});

test("Admin remains cross-tambon; welfare remains collection-only", () => {
  assert.match(spec, /Admin retains broad operational authority/);
  assert.match(spec, /welfare fund remains collection-only/i);
});

test("no Production policy changes or deployments are authorized", () => {
  assert.match(spec, /Existing Production policies are not changed/i);
  assert.match(spec, /Do not enable member-fund write paths/i);
});
