import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const source = await readFile(new URL("index.html", root), "utf8");
const permissionMigration = await readFile(new URL("supabase/migrations/20261216031204_v10115_approval_guard_admin_takeover_audit_v2.sql", root), "utf8");
const applicationPolicy = await readFile(new URL("supabase/migrations/20261217074639_tighten_application_read_to_admin_and_scoped_registrar_20261217.sql", root), "utf8");
const loaderDoc = await readFile(new URL("docs/v101-role-scoped-login-readiness.md", root), "utf8");
const roleDoc = await readFile(new URL("docs/v101-role-scoped-read-loader-gate.md", root), "utf8");

function blockAfter(text, marker, nextMarker) {
  const start = text.indexOf(marker);
  assert.ok(start >= 0, `missing source marker: ${marker}`);
  const end = text.indexOf(nextMarker, start + marker.length);
  assert.ok(end > start, `missing end marker: ${nextMarker}`);
  return text.slice(start, end);
}

test("latest permission helper keeps Admin above per-user overrides", () => {
  const helper = blockAfter(permissionMigration, "create or replace function private.v67_has_permission", "create or replace function private.v67_user_has_permission");
  assert.match(helper, /when p\.app_role = 'admin' then true[\s\S]*?when p\.permission_overrides \? permission_key then/);
  for (const role of ["executive", "treasurer", "registrar", "collector", "auditor", "member"]) {
    assert.match(helper, new RegExp(`when '${role}' then permission_key in`));
  }
  assert.match(helper, /else false/);
});

test("application SELECT stays restricted to Admin or scoped Registrar", () => {
  assert.match(applicationPolicy, /private\.v67_profile_role\(\) = 'admin'/);
  assert.match(applicationPolicy, /private\.v67_profile_role\(\) = 'registrar'/);
  assert.match(applicationPolicy, /private\.v67_has_permission\('applications\.read'::text\)/);
  assert.match(applicationPolicy, /tambon_id = private\.v67_profile_tambon\(\)/);
  assert.doesNotMatch(applicationPolicy, /'executive'|'auditor'/);
});

test("Production login and session revalidation remain Admin-only", () => {
  const login = blockAfter(source, "async function sbStaffLogin(", "F.staffLogin=");
  const revalidate = blockAfter(source, "async function v67RevalidateSession()", "async function sbStaffLogin(");
  assert.match(login, /if\s*\(p\.role\s*!==\s*'admin'\)/);
  assert.match(revalidate, /APP_IS_PRODUCTION&&p\.role!=='admin'/);
});

test("non-Admin all-resource loader remains a known blocked architecture", () => {
  const adapter = blockAfter(source, "const V67Adapter = (() =>", "})();");
  assert.match(adapter, /const names=\[/);
  assert.match(adapter, /const data=await Promise\.all\(names\.map/);
  assert.match(adapter, /return \{load,counts\}/);
  assert.match(loaderDoc, /all-table Promise\.all/);
  assert.match(roleDoc, /Never issue a broad all-table/);
});

test("legacy UI permission mapping is explicit and unknown keys fail closed", () => {
  const mapping = blockAfter(source, "const V67_OLD_PERMS={", "const V67_SUPPORTED_OLD_PERMS=");
  const overrideMapper = blockAfter(source, "function v67MapOverrides(raw)", "async function v67FetchProfile");
  for (const key of ["members.read", "applications.read", "payments.read", "claims.read", "expenses.read", "funds.read", "reports.read", "audit.read", "approvals.decide", "documents.read", "member_portal.read"]) {
    assert.ok(mapping.includes(`'${key}'`), `missing UI mapping for ${key}`);
  }
  assert.match(overrideMapper, /\(V67_OLD_PERMS\[key\]\|\|\[\]\)/);
  assert.match(overrideMapper, /val===true\?'allow':val===false\?'deny':null/);
});

test("readiness docs explicitly prohibit enabling roles before policy parity", () => {
  assert.match(loaderDoc, /does not yet enable non-Admin Production access/i);
  assert.match(roleDoc, /Do not change the Production gate/);
});
