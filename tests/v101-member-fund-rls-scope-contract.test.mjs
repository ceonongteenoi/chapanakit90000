import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");
const [core, relationMigration, policyMigration, approvalGuard, spec] = await Promise.all([
  read("supabase/migrations/20261129150434_v67_core_schema_and_rls.sql"),
  read("supabase/migrations/20261129155700_v67_member_relations_and_legacy_meta.sql"),
  read("supabase/migrations/20261129155754_v67_member_funds_policy_tuning.sql"),
  read("supabase/migrations/20261216031204_v10115_approval_guard_admin_takeover_audit_v2.sql"),
  read("docs/v101-member-fund-rls-scope-contract.md"),
]);

test("fund schema has no explicit many-tambon coverage relation in the inspected baseline", () => {
  assert.match(core, /is_central boolean not null default false/);
  assert.match(core, /tambon_id uuid references public\.v67_tambons\(id\)/);
  assert.doesNotMatch(core, /create table if not exists public\.v67_fund_tambons/);
  assert.match(spec, /There is no explicit fund-to-many-tambons mapping table/);
});

test("current member-fund write policies are role-only", () => {
  for (const operation of ["insert", "update", "delete"]) {
    assert.match(policyMigration, new RegExp("for " + operation + " to authenticated"));
  }
  assert.match(policyMigration, /private\.v67_profile_role\(\) in \('admin','treasurer'\)/);
  assert.doesNotMatch(policyMigration, /v67_has_permission|tambon_id|is_central/);
});

test("relationship has one unique pair and only three lifecycle statuses", () => {
  assert.match(relationMigration, /unique \(member_id, fund_id\)/);
  assert.match(relationMigration, /'active','inactive','ended'/);
});

test("effective permission resolver is distinct from role-only member-fund policies", () => {
  assert.match(core, /create or replace function private\.v67_has_permission/);
  assert.match(approvalGuard, /when p\.app_role = 'admin' then true/);
  assert.match(policyMigration, /private\.v67_profile_role\(\) in \('admin','treasurer'\)/);
  assert.doesNotMatch(policyMigration, /v67_has_permission/);
});

test("contract covers old/new scope, rejoin, no hard delete, and central fund boundary", () => {
  for (const phrase of [
    "both the person and the selected fund",
    "both old and new row",
    "Reactivate the existing unique pair",
    "do not expose routine hard-delete to Treasurer",
    "cannot silently gain additional coverage",
    "welfare fund remains collection-only",
  ]) assert.ok(spec.includes(phrase), phrase);
});

test("no production policy changes or deployments are authorized in this design PR", () => {
  assert.match(spec, /Existing production policies are not changed by this PR/);
  assert.match(spec, /Do not deploy a replacement policy/);
});
