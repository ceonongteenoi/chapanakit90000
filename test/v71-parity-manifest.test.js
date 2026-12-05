import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const policyPath = new URL("../supabase/tests/v71_production_policy_parity_manifest.sql", import.meta.url);
const aclPath = new URL("../supabase/tests/v71_production_acl_parity_manifest.sql", import.meta.url);
const policySql = readFileSync(policyPath, "utf8");
const aclSql = readFileSync(aclPath, "utf8");

function expectedTableNames(sql, cteName) {
  const start = sql.indexOf(`with ${cteName}(`);
  assert.notEqual(start, -1, `missing ${cteName} manifest`);
  const end = sql.indexOf("\n  ),", start);
  assert.notEqual(end, -1, `unterminated ${cteName} manifest`);
  return [...sql.slice(start, end).matchAll(/^\s*\('([^']+)'\s*,/gm)].map((m) => m[1]);
}

test("Production RLS parity manifest is a 25-table read-only assertion", () => {
  assert.match(policySql, /Read-only assertion test/i);
  assert.match(policySql, /v_table_count <> 25/);
  assert.deepEqual(expectedTableNames(policySql, "expected"), [
    "kv", "v67_app_settings", "v67_applications", "v67_approval_requests",
    "v67_audit_events", "v67_claim_beneficiaries", "v67_claims", "v67_documents",
    "v67_expenses", "v67_funds", "v67_levy_items", "v67_levy_rounds",
    "v67_member_beneficiaries", "v67_member_funds", "v67_member_portal_credentials",
    "v67_member_portal_events", "v67_member_portal_sessions", "v67_member_requests",
    "v67_members", "v67_notification_outbox", "v67_payments", "v67_profiles",
    "v67_tambons", "v70_donations", "v70_sync_operations"
  ]);
});

test("Production ACL parity manifest is a 25-table read-only assertion", () => {
  assert.match(aclSql, /Read-only assertion test/i);
  assert.deepEqual(expectedTableNames(aclSql, "expected"), [
    "kv", "v67_app_settings", "v67_applications", "v67_approval_requests",
    "v67_audit_events", "v67_claim_beneficiaries", "v67_claims", "v67_documents",
    "v67_expenses", "v67_funds", "v67_levy_items", "v67_levy_rounds",
    "v67_member_beneficiaries", "v67_member_funds", "v67_member_portal_credentials",
    "v67_member_portal_events", "v67_member_portal_sessions", "v67_member_requests",
    "v67_members", "v67_notification_outbox", "v67_payments", "v67_profiles",
    "v67_tambons", "v70_donations", "v70_sync_operations"
  ]);
});
