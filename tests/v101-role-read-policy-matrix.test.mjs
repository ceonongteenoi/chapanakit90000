import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
async function source(path) {
  return readFile(new URL(path, root), "utf8");
}
function section(text, start, end) {
  const i = text.indexOf(start);
  assert.ok(i >= 0, `missing marker: ${start}`);
  const j = text.indexOf(end, i + start.length);
  assert.ok(j > i, `missing end marker: ${end}`);
  return text.slice(i, j);
}

test("latest role permission helper remains fail-closed and Admin-first", async () => {
  const sql = await source("supabase/migrations/20261216031204_v10115_approval_guard_admin_takeover_audit_v2.sql");
  assert.match(sql, /when p\.app_role = 'admin' then true[\s\S]*?when p\.permission_overrides \? permission_key then/);
  for (const role of ["executive", "treasurer", "registrar", "collector", "auditor", "member"]) {
    assert.match(sql, new RegExp(`when '${role}' then permission_key in`));
  }
  assert.match(sql, /else false/);
});

test("members, payments and claims keep role and row-scope predicates", async () => {
  const sql = await source("supabase/migrations/20261129150434_v67_core_schema_and_rls.sql");
  const members = section(sql, "create policy v67_members_read", "create policy v67_members_insert");
  const payments = section(sql, "create policy v67_payments_read", "create policy v67_payments_insert");
  const claims = section(sql, "create policy v67_claims_read", "create policy v67_claims_insert");
  assert.match(members, /private\.v67_has_permission\('members\.read'\)/);
  assert.match(members, /tambon_id=private\.v67_profile_tambon\(\)/);
  assert.match(members, /id=private\.v67_profile_member\(\)/);
  assert.match(payments, /private\.v67_profile_role\(\) in \('admin','executive','auditor'\)/);
  assert.match(payments, /private\.v67_has_permission\('payments\.read'\)/);
  assert.match(payments, /m\.tambon_id=private\.v67_profile_tambon\(\)/);
  assert.match(claims, /private\.v67_has_permission\('claims\.read'\)/);
  assert.match(claims, /tambon_id=private\.v67_profile_tambon\(\)/);
  assert.match(claims, /member_id=private\.v67_profile_member\(\)/);
});

test("applications remain Admin or scoped Registrar only", async () => {
  const sql = await source("supabase/migrations/20261217074639_tighten_application_read_to_admin_and_scoped_registrar_20261217.sql");
  assert.match(sql, /private\.v67_profile_role\(\) = 'admin'/);
  assert.match(sql, /private\.v67_profile_role\(\) = 'registrar'/);
  assert.match(sql, /private\.v67_has_permission\('applications\.read'::text\)/);
  assert.match(sql, /tambon_id = private\.v67_profile_tambon\(\)/);
  assert.doesNotMatch(sql, /'executive'|'auditor'|'treasurer'|'collector'/);
});

test("Treasurer fund, expense and levy reads require local non-central fund scope", async () => {
  const funds = await source("supabase/migrations/20261201011505_v70_scope_funds_by_tambon.sql");
  const expenses = await source("supabase/migrations/20261201011349_v70_scope_expenses_and_levy_by_tambon.sql");
  assert.match(funds, /private\.v67_has_permission\('funds\.read'\)/);
  assert.match(funds, /tambon_id = private\.v67_profile_tambon\(\)/);
  assert.match(funds, /is_central = false/);
  assert.match(expenses, /private\.v67_has_permission\('expenses\.read'\)/);
  assert.match(expenses, /f\.tambon_id = private\.v67_profile_tambon\(\)/);
  assert.match(expenses, /f\.is_central = false/);
  assert.match(expenses, /private\.v67_has_permission\('payments\.read'\)/);
});

test("member-fund and claim-beneficiary reads retain both ownership and scope paths", async () => {
  const memberFunds = await source("supabase/migrations/20261201014533_v70_scope_member_funds_reads_by_tambon.sql");
  const claimBene = await source("supabase/migrations/20261201010610_v70_scope_claim_beneficiary_reads.sql");
  assert.match(memberFunds, /array\['admin','executive','auditor'\]/);
  assert.match(memberFunds, /member_id = private\.v67_profile_member\(\)/);
  assert.match(memberFunds, /private\.v67_has_permission\('members\.read'\)/);
  assert.match(memberFunds, /f\.is_central = false/);
  assert.match(claimBene, /array\['admin'::text,'executive'::text,'auditor'::text\]/);
  assert.match(claimBene, /private\.v67_has_permission\('claims\.read'::text\)/);
  assert.match(claimBene, /c\.tambon_id = private\.v67_profile_tambon\(\)/);
  assert.match(claimBene, /c\.member_id = private\.v67_profile_member\(\)/);
});

test("documents, audit, notifications and donations do not become blanket staff reads", async () => {
  const core = await source("supabase/migrations/20261129150434_v67_core_schema_and_rls.sql");
  const docs = await source("supabase/migrations/20261129150514_v67_seed_funds_profiles_and_indexes.sql");
  const donations = await source("supabase/migrations/20261201024835_v70_prepare_donations_and_adapter_schema.sql");
  const audit = section(core, "create policy v67_audit_read", "create policy v67_notifications_read");
  const notification = section(core, "create policy v67_notifications_read", "create policy v67_notifications_update");
  const documentRead = section(docs, "create policy v67_documents_read", "create index if not exists v67_profiles_tambon_idx");
  assert.match(audit, /private\.v67_profile_role\(\) in \('admin','auditor'\)/);
  assert.match(notification, /recipient_user_id=\(select auth\.uid\(\)\)/);
  assert.match(notification, /recipient_member_id=private\.v67_profile_member\(\)/);
  assert.match(documentRead, /private\.v67_profile_role\(\) in \('registrar','treasurer','collector'\)/);
  assert.match(donations, /private\.v67_profile_role\(\) = any \(array\['admin','executive','auditor'\]/);
  assert.match(donations, /private\.v67_has_permission\('payments\.read'\)/);
});

test("Production remains Admin-only until a role-scoped loader is implemented", async () => {
  const html = await source("index.html");
  const login = section(html, "async function sbStaffLogin(", "F.staffLogin=");
  const revalidate = section(html, "async function v67RevalidateSession()", "async function sbStaffLogin(");
  assert.match(login, /if\s*\(p\.role\s*!==\s*'admin'\)/);
  assert.match(revalidate, /APP_IS_PRODUCTION&&p\.role!=='admin'/);
});

test("matrix explicitly blocks raw application payloads and incomplete totals", async () => {
  const doc = await source("docs/v101-role-read-policy-matrix.md");
  assert.match(doc, /applicant_data/);
  assert.match(doc, /dedicated minimized read DTO/);
  assert.match(doc, /Never translate a 401\/403 into an empty array/);
  assert.match(doc, /Never calculate balances, arrears, collection totals, or reports from a partially loaded dataset/);
});
