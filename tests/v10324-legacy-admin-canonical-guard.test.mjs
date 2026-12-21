import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const adminUsers = readFileSync(new URL("../supabase/functions/admin-users/index.ts", import.meta.url), "utf8");
const staffAdmin = readFileSync(new URL("../supabase/functions/staff-admin/index.ts", import.meta.url), "utf8");
const canonical = readFileSync(new URL("../supabase/deployed-source-snapshots/2026-12-21/v67-user-admin/index.ts", import.meta.url), "utf8");
const adminSnapshot = readFileSync(new URL("../supabase/deployed-source-snapshots/2026-12-21/admin-users/index.ts", import.meta.url), "utf8");
const staffSnapshot = readFileSync(new URL("../supabase/deployed-source-snapshots/2026-12-21/staff-admin/index.ts", import.meta.url), "utf8");

for (const [name, source] of [["admin-users", adminUsers], ["staff-admin", staffAdmin]]) {
  test(name + " is retired and fails closed", () => {
    assert.match(source, /legacy_endpoint_retired/);
    assert.match(source, /status: 410|reply\(410/);
    assert.match(source, /v67-user-admin/);
    assert.doesNotMatch(source, /auth\.admin\.(createUser|updateUserById|deleteUser|listUsers)/);
    assert.doesNotMatch(source, /app_metadata/);
    assert.doesNotMatch(source, /from\(["']v67_profiles["']\)/);
  });
}

test("canonical v67-user-admin uses active v67_profiles as caller authority", () => {
  assert.match(canonical, /auth\.getUser\(token\)/);
  assert.match(canonical, /from\("v67_profiles"\)/);
  assert.match(canonical, /callerProfile\.app_role!=="admin"/);
  assert.match(canonical, /callerProfile\.is_active!==true/);
});

test("canonical account create and update persist role state in v67_profiles", () => {
  assert.match(canonical, /from\("v67_profiles"\)\.upsert/);
  assert.match(canonical, /app_role:role/);
  assert.match(canonical, /is_active:true/);
  assert.match(canonical, /from\("v67_profiles"\)\s*\.update\(patch\)/);
  assert.match(canonical, /patch\.app_role=String\(body\.role\)/);
  assert.match(canonical, /patch\.is_active=body\.active===true/);
});

test("original deployed legacy sources are preserved for audit and rollback review", () => {
  assert.match(adminSnapshot, /app_metadata/);
  assert.match(staffSnapshot, /app_metadata/);
  assert.match(adminSnapshot, /createUser/);
  assert.match(staffSnapshot, /updateUserById/);
});

test("retired handlers contain no privileged Auth Admin API calls", () => {
  assert.doesNotMatch(adminUsers, /admin\.auth\.admin/);
  assert.doesNotMatch(staffAdmin, /admin\.auth\.admin/);
});
