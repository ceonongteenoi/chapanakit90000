import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const migrationDir = new URL("supabase/migrations/", root);
const files = (await readdir(migrationDir)).filter((name) => name.endsWith(".sql")).sort();

const classes = {
  schema_or_policy: [
    "20261128042701_shared_auth_role_based_kv.sql",
    "20261128042752_revoke_public_rls_trigger_exec.sql",
    "20261128092144_enforce_active_staff_roles.sql",
    "20261128092310_move_staff_role_lookup_to_private_schema.sql",
    "20261129150551_v67_security_scope_audit_and_auth_triggers.sql",
    "20261129152439_v67_rls_policy_consolidation_and_fk_indexes.sql",
    "20261129155700_v67_member_relations_and_legacy_meta.sql",
    "20261129155733_v67_legacy_compatibility_fields.sql",
    "20261129155754_v67_member_funds_policy_tuning.sql",
    "20261130001940_member_portal_credentials.sql",
    "20261130002228_member_portal_audit_events.sql",
    "20261130002312_member_portal_explicit_deny_policies.sql",
    "20261130044643_v69_member_portal_sessions.sql",
    "20261201010610_v70_scope_claim_beneficiary_reads.sql",
    "20261201011349_v70_scope_expenses_and_levy_by_tambon.sql",
    "20261201011426_v70_scope_payments_claims_member_funds_and_levy_items.sql",
    "20261201011432_v70_fix_member_funds_insert_scope.sql",
    "20261201011505_v70_scope_funds_by_tambon.sql",
    "20261201014533_v70_scope_member_funds_reads_by_tambon.sql",
    "20261201020427_v70_member_beneficiary_permission_scope.sql",
    "20261201023034_v70_scope_member_requests_and_document_uploads.sql",
    "20261201023114_v70_lock_legacy_kv_to_active_admin.sql",
    "20261201023222_v70_enforce_fund_and_levy_write_permissions.sql",
    "20261201023303_v70_align_member_and_levy_reads_with_permission_overrides.sql",
    "20261201023945_v70_enforce_claim_create_permission.sql",
    "20261201024749_v70_validate_payment_fund_tambon_scope.sql",
    "20261201024835_v70_prepare_donations_and_adapter_schema.sql",
    "20261201042513_v70_sync_operations_ledger.sql",
    "20261201042728_v70_beneficiary_legacy_idempotency_index.sql",
    "20261201045613_v70_sync_client_deny_and_donation_fund_index.sql",
    "20261201045648_v70_member_portal_fk_indexes.sql",
    "20261203003906_fix_v67_new_user_null_app_role.sql",
    "20261214074022_v10049_allow_application_sync_entity.sql",
    "20261216031204_v10115_approval_guard_admin_takeover_audit_v2.sql",
    "20261216032056_v10116_lock_audit_client_insert.sql",
    "20261216032214_v10117_restrict_audit_trigger_function_execution.sql",
    "20261217074621_restrict_application_reads_remove_exec_auditor_broad_access_20261217.sql",
    "20261217074639_tighten_application_read_to_admin_and_scoped_registrar_20261217.sql",
    "20261218090000_v10154_harden_member_fund_relationships.sql",
    "20261218091500_v10155_admin_member_fund_correction.sql",
    // V101.60 is a schema/policy candidate; CI validates it only in the disposable PG17 slice.
    "20261220120000_v10160_nonforgeable_member_fund_correction.sql",
    "20261220133000_v10163_admin_correction_idempotency.sql",
    // V101.65 is a narrow schema privilege correction; CI verifies Production-shaped default ACL behavior.
    "20261220150000_v10165_revoke_legacy_admin_correction_service_role.sql",
    // V103.60 adds explicit per-user Treasurer fund assignments and scoped policies.
    "20261223120000_v10360_treasurer_fund_assignments.sql",
    // V103.66 is a server-only application-to-fund junction candidate with exact-key backfill and quarantine.
    "20261223140000_v10366_application_fund_links.sql",
    // V103.67 maps document visibility through exact parent fund relationships and exact Storage object metadata.
    "20261223150000_v10367_document_fund_scope.sql",
    // V103.68 adds a JWT-authorized atomic application + multi-fund submit RPC; candidate only.
    "20261224100000_v10368_atomic_application_submit.sql",
    // V103.69 adds exact-key application submit mapping, central-fund eligibility and server numbering.
    "20261224120000_v10369_application_submit_api.sql",
    // V103.77 revokes direct authenticated execution of the low-level atomic submit RPC.
    "20261224130000_v10377_restrict_direct_atomic_submit_rpc.sql",
    // V103.96 adds a minimized, audited application list RPC; all data reads are re-authorized per call.
    "20261228100000_v10396_audited_application_list_rpc.sql",
    // V104.00 adds an audited, minimized application review RPC on the canonical V67 schema.
    "20261228120000_v10400_audited_application_review_rpc.sql",
    // V104.10 adds an audited PII-free dashboard aggregate RPC.
    "20261229100000_v10410_audited_dashboard_aggregate_rpc.sql",
    // V104.19 adds bounded, audited application-number-only search; it never queries applicant_data.
    "20261229110000_v10419_audited_application_number_search_rpc.sql",
  ],
  reference_seed: ["20261129150434_v67_core_schema_and_rls.sql"],
  seed_data: ["20261129150514_v67_seed_funds_profiles_and_indexes.sql"],
  synthetic_import: [
    "20261129152135_v67_import_synthetic_members_and_payments.sql",
    "20261129152303_v67_import_synthetic_applications_and_claims.sql",
    "20261129152333_v67_import_synthetic_expenses_and_levy_rounds.sql",
  ],
  backup_only: ["20261217074016_backup_legacy_kv_before_migration_20261217.sql"],
  destructive_reset: ["20261208030018_backup_and_reset_test_records_20261208.sql"],
};

const flattened = Object.values(classes).flat();
const unique = new Set(flattened);
const blocked = [
  ...classes.seed_data,
  ...classes.synthetic_import,
  ...classes.backup_only,
  ...classes.destructive_reset,
];

test("all repository SQL migrations are explicitly classified exactly once", () => {
  assert.equal(files.length, 60, "migration count changed; review and update this inventory");
  assert.equal(unique.size, flattened.length, "a migration appears in multiple classes");
  assert.deepEqual([...files].sort(), [...flattened].sort(), "unclassified or stale migration inventory");
});

test("the V67 core migration only seeds fixed reference tambons", async () => {
  const sql = await readFile(new URL(classes.reference_seed[0], migrationDir), "utf8");
  assert.match(sql, /insert\s+into\s+public\.v67_tambons\s*\(code\s*,\s*name\)/i);
  assert.match(sql, /\('BAN_LAO','บ้านเหล่า'\)[\s\S]*\('NONG_BUA','หนองบัว'\)[\s\S]*\('PA_FAEK','ป่าแฝก'\)[\s\S]*\('DON_TAN','ดอนตาล'\)/);
  assert.match(sql, /on\s+conflict\s*\(code\)\s*do\s+nothing/i);
  assert.doesNotMatch(sql, /insert\s+into\s+public\.(?:v67_members|v67_funds|v67_profiles|v67_payments|v67_applications)\b/i);
});

test("dangerous data migrations are blocked from blind replay", async () => {
  for (const name of blocked) {
    const sql = await readFile(new URL(name, migrationDir), "utf8");
    assert.ok(sql.trim().length > 0, name);
    if (classes.destructive_reset.includes(name)) {
      assert.match(sql, /delete\s+from\s+public\.v67_payments/i);
      assert.match(sql, /delete\s+from\s+public\.v67_members/i);
      assert.match(sql, /update\s+public\.v67_expenses/i);
    }
    if (classes.synthetic_import.includes(name)) {
      assert.match(sql, /public\.kv/i);
      assert.match(sql, /insert\s+into\s+public\./i);
    }
    if (classes.seed_data.includes(name)) {
      assert.match(sql, /insert\s+into\s+public\.v67_funds/i);
      assert.match(sql, /insert\s+into\s+public\.v67_profiles/i);
    }
    if (classes.backup_only.includes(name)) {
      assert.match(sql, /create\s+table\s+maintenance_backup/i);
      assert.match(sql, /from\s+public\.kv/i);
    }
  }
});

test("migration inventory documents replay and bootstrap blockers", async () => {
  const doc = await readFile(new URL("docs/v101-migration-replay-safety-inventory.md", root), "utf8");
  assert.match(doc, /60 SQL migration files/);
  assert.match(doc, /Never run as part of an automated migration replay or CI setup/);
  assert.match(doc, /Never pass Production credentials, Supabase service-role keys, or any real user data into CI/);
  assert.match(doc, /public\.rls_auto_enable\(\)/);
  assert.match(doc, /storage\.objects/);
  assert.match(doc, /supabase_realtime/);
  assert.match(doc, /No SQL migration, Supabase write, schema\/RLS\/Auth change/);
});
