import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const audit = JSON.parse(readFileSync(new URL("./v10074-application-rls-snapshot.json", import.meta.url), "utf8"));

test("applications table has RLS enabled but not forced", () => {
  assert.equal(audit.tables["public.v67_applications"].rls_enabled, true);
  assert.equal(audit.tables["public.v67_applications"].force_rls, false);
});

test("application insert policy checks generic create permission and tambon, not selected fund grants", () => {
  const p = audit.application_policies.insert.with_check;
  assert.match(p, /applications\.create/);
  assert.match(p, /tambon_id/);
  assert.equal(audit.fund_grant_storage.application_insert_policy_checks_fund_specific_grant, false);
});

test("registrar has generic application update permission but not approval decision permission", () => {
  assert.ok(audit.permission_helper.role_permissions.registrar.includes("applications.update"));
  assert.equal(audit.permission_helper.role_permissions.registrar.includes("approvals.decide"), false);
  assert.ok(audit.permission_helper.role_permissions.executive.includes("approvals.decide"));
});

test("application update RLS checks applications.update and has no separate decision permission", () => {
  const p = audit.application_policies.update;
  assert.match(p.using, /applications\.update/);
  assert.match(p.with_check, /applications\.update/);
  assert.doesNotMatch(p.using, /approvals\.decide/);
  assert.doesNotMatch(p.with_check, /approvals\.decide/);
});

test("application table grants authenticated broad DML, with RLS as the row-level boundary", () => {
  assert.deepEqual(audit.tables["public.v67_applications"].authenticated_table_privileges, ["SELECT", "INSERT", "UPDATE", "DELETE"]);
  assert.deepEqual(audit.tables["public.v67_applications"].authenticated_column_update_privileges, ["status", "decided_at", "decision_note"]);
  assert.equal(audit.application_policies.delete_policy_present, false);
});

test("no application status-transition trigger exists in the inspected trigger inventory", () => {
  assert.equal(audit.application_triggers.length, 2);
  assert.ok(audit.application_triggers.every(x => /audit|touch_updated_at/.test(x)));
});

test("audit trigger uses a locked-down search path but does not hash row values or assign application tambon", () => {
  assert.equal(audit.audit_helper.security_definer, true);
  assert.equal(audit.audit_helper.search_path, "");
  assert.equal(audit.audit_helper.hashes_old_or_new_field_values, false);
  assert.equal(audit.audit_helper.application_tambon_id_populated, false);
});

test("sync ledger remains closed to browser roles", () => {
  assert.equal(audit.tables["public.v70_sync_operations"].authenticated_policy, "ALL USING false WITH CHECK false");
});

test("security advisor warning is captured without applying an Auth setting change", () => {
  assert.equal(audit.security_advisor[0].name, "auth_leaked_password_protection");
  assert.equal(audit.security_advisor[0].status, "disabled");
  assert.equal(audit.boundaries.auth_settings_changes, false);
});

test("audit snapshot confirms read-only boundary", () => {
  assert.equal(audit.boundaries.business_rows_read, false);
  assert.equal(audit.boundaries.secrets_read, false);
  assert.equal(audit.boundaries.writes, false);
  assert.equal(audit.boundaries.ddl, false);
  assert.equal(audit.boundaries.policy_changes, false);
});
