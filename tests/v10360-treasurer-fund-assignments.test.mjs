import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const migration = await readFile(new URL("../supabase/migrations/20261223120000_v10360_treasurer_fund_assignments.sql", import.meta.url), "utf8");
const app = await readFile(new URL("../index.html", import.meta.url), "utf8");

test("assignment storage is private, audited, and one-active-per-user-fund", () => {
  assert.match(migration, /create table if not exists private\.v67_user_fund_assignments/i);
  assert.match(migration, /where is_active/i);
  assert.match(migration, /revoke all on table private\.v67_user_fund_assignments[\s\S]*from public, anon, authenticated, service_role/i);
  assert.match(migration, /after insert or update on private\.v67_user_fund_assignments[\s\S]*private\.v67_audit_row/i);
});

test("server-side access predicate enforces role, active profile, assignment, same tambon and active non-central fund", () => {
  assert.match(migration, /private\.v67_treasurer_has_fund_access/i);
  assert.match(migration, /p\.app_role = 'treasurer'/i);
  assert.match(migration, /p\.is_active = true/i);
  assert.match(migration, /a\.is_active = true/i);
  assert.match(migration, /f\.is_active = true/i);
  assert.match(migration, /f\.is_central = false/i);
  assert.match(migration, /f\.tambon_id = p\.tambon_id/i);
  assert.match(migration, /private\.v67_has_permission\(p_permission\)/i);
});

test("Admin RPCs enforce target Treasurer and same-tambon active non-central fund", () => {
  assert.match(migration, /v67_admin_assign_treasurer_fund/i);
  assert.match(migration, /v67_admin_revoke_treasurer_fund/i);
  assert.match(migration, /v_target_role is distinct from 'treasurer'/i);
  assert.match(migration, /v_fund_active is distinct from true/i);
  assert.match(migration, /v_fund_central is distinct from false/i);
  assert.match(migration, /v_fund_tambon is distinct from v_target_tambon/i);
  assert.match(migration, /char_length\(v_reason\) < 10/i);
});

test("assignment history is exposed only through an Admin-gated RPC", () => {
  assert.match(migration, /v67_admin_list_treasurer_fund_assignments\(\)/i);
  assert.match(migration, /Only an active Admin may list Treasurer fund assignments/i);
  assert.match(migration, /revoke all on function public\.v67_admin_list_treasurer_fund_assignments\(\)[\s\S]*from public, anon, service_role/i);
  assert.match(migration, /grant execute on function public\.v67_admin_list_treasurer_fund_assignments\(\)[\s\S]*to authenticated/i);
  assert.match(migration, /'assignment_reason', q\.assignment_reason/i);
  assert.match(migration, /'revocation_reason', q\.revocation_reason/i);
});

test("Treasurer policies require exact fund assignment; claims update and fund create/delete stay gated", () => {
  assert.match(migration, /create policy v67_funds_read[\s\S]*v67_treasurer_has_fund_access\(id, 'funds\.read'\)/i);
  assert.match(migration, /drop policy if exists v67_funds_manage/i);
  assert.match(migration, /drop policy if exists v67_levy_rounds_manage/i);
  assert.match(migration, /drop policy if exists v67_levy_items_manage/i);
  assert.match(migration, /drop policy if exists v67_expenses_manage/i);
  assert.match(migration, /create policy v67_member_funds_insert[\s\S]*v67_treasurer_has_fund_access\(fund_id, 'funds\.update'\)/i);
  assert.match(migration, /create policy v67_payments_update[\s\S]*v67_treasurer_has_fund_access\(fund_id, 'payments\.update'\)/i);
  assert.match(migration, /create policy v67_claims_update[\s\S]*array\['admin','executive'\]/i);
  assert.match(migration, /create policy v67_funds_insert[\s\S]*private\.v67_profile_role\(\) = 'admin'/i);
  assert.match(migration, /create policy v67_funds_delete[\s\S]*private\.v67_profile_role\(\) = 'admin'/i);
  const fundUpdate = migration.split("create policy v67_funds_update")[1]?.split("drop policy if exists v67_funds_delete")[0] ?? "";
  assert.match(fundUpdate, /tambon_id = private\.v67_profile_tambon\(\)/i);
  assert.match(fundUpdate, /is_central = false/i);
  assert.match(fundUpdate, /is_active = true/i);
  assert.doesNotMatch(migration, /create policy v67_member_funds_delete/i);
});

test("central fund exception is removed from Treasurer payment updates", () => {
  const updatePolicy = migration.split("create policy v67_payments_update")[1]?.split("drop policy if exists v67_claims_read")[0] ?? "";
  assert.match(updatePolicy, /v67_treasurer_has_fund_access\(fund_id, 'payments\.update'\)/i);
  assert.doesNotMatch(updatePolicy, /f\.is_central = true/i);
});

test("Storage, Auth, and payment-proof authorization are not changed", () => {
  assert.doesNotMatch(migration, /storage\.objects/i);
  assert.doesNotMatch(migration, /auth\.users/i);
  assert.doesNotMatch(migration, /payment_proofs?/i);
});

test("Admin UI loads Treasurer assignments through the gated RPC and uses server-side grant/revoke RPCs", () => {
  assert.match(app, /มอบหมายกองทุน Treasurer/);
  assert.match(app, /v67_admin_list_treasurer_fund_assignments/);
  assert.match(app, /v67_admin_assign_treasurer_fund/);
  assert.match(app, /v67_admin_revoke_treasurer_fund/);
  assert.match(app, /data-form="taAssign"/);
  assert.match(app, /data-form="taRevoke"/);
  assert.match(app, /function taRender/);
  assert.match(app, /u\.role==='treasurer'&&u\.active/);
  assert.match(app, /fund\.is_central/);
  assert.match(app, /fund\.tambon_id!==u\.tambon_id/);
});

test("Admin assignment selector filters funds to the selected Treasurer tambon", () => {
  assert.match(app, /function taEligibleFunds\(userId\)/);
  assert.match(app, /const tambonId=user\.tambon_id/);
  assert.match(app, /if\(!tambonId\)return \[\]/);
  assert.match(app, /tambon_id:u\.tambon_id\|\|null/);
  assert.match(app, /TA\.funds\.filter\(f=>f\.tambon_id===tambonId&&f\.is_active&&!f\.is_central\)/);
  assert.match(app, /data-onchange="taUser"/);
  assert.match(app, /CHG\.taUser=el=>taUpdateFundOptions\(el\.value\)/);
  assert.match(app, /taFundScopeNote/);
});
