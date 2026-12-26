import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const report = read("../docs/V10328-live-admin-endpoint-release-gate.md");
const inventory = read("../supabase/deployed-source-snapshots/2026-12-21/README.md");
const adminSnapshot = read("../supabase/deployed-source-snapshots/2026-12-21/admin-users/index.ts");
const staffSnapshot = read("../supabase/deployed-source-snapshots/2026-12-21/staff-admin/index.ts");
const canonical = read("../supabase/deployed-source-snapshots/2026-12-21/v67-user-admin/index.ts");
const adminRepo = read("../supabase/functions/admin-users/index.ts");
const staffRepo = read("../supabase/functions/staff-admin/index.ts");
const html = read("../index.html");

test("report distinguishes active Production legacy functions from repository retirement stubs", () => {
  assert.match(inventory, /admin-users \| ACTIVE \| 5/);
  assert.match(inventory, /staff-admin \| ACTIVE \| 3/);
  assert.match(adminSnapshot, /app_metadata\?\.app_role === 'admin'/);
  assert.match(staffSnapshot, /callerMeta\.app_role !== "admin"/);
  assert.match(adminRepo, /reply\(410/);
  assert.match(staffRepo, /reply\(410/);
  assert.match(report, /GitHub merge does not deploy Supabase Edge Functions/);
});

test("captured legacy sources authorize from Auth metadata and use privileged Auth Admin operations", () => {
  assert.match(adminSnapshot, /auth\.getUser\(token\)/);
  assert.match(adminSnapshot, /admin\.auth\.admin\.(createUser|updateUserById|deleteUser)/);
  assert.match(staffSnapshot, /auth\.getUser\(token\)/);
  assert.match(staffSnapshot, /admin\.auth\.admin\.updateUserById/);
  assert.doesNotMatch(adminSnapshot, /from\(['"]v67_profiles['"]\)/);
  assert.doesNotMatch(staffSnapshot, /from\(['"]v67_profiles['"]\)/);
});

test("current frontend account administration calls the canonical v67-user-admin endpoint", () => {
  assert.match(html, /functions\/v1\/v67-user-admin/);
  assert.doesNotMatch(html, /functions\/v1\/(admin-users|staff-admin)/);
});

test("canonical v9 uses profile authority but role-only active downgrade has no global sign-out", () => {
  assert.match(canonical, /auth\.getUser\(token\)/);
  assert.match(canonical, /from\("v67_profiles"\)/);
  assert.match(canonical, /callerProfile\.app_role!=="admin"/);
  assert.match(canonical, /patch\.app_role=String\(body\.role\)/);
  assert.match(canonical, /await admin\.auth\.admin\.signOut\(userId,"global"\)/);
  assert.match(canonical, /if\(updated\.is_active===false\).*signOut/s);
  assert.match(report, /role-only changes while remaining active do not trigger global sign-out/);
});

test("release gate blocks claiming that V103.27 prototype fixes Production", () => {
  assert.match(report, /V103\.27 disposable prototype does not fix this deployed function/);
  assert.match(report, /actual v67_profiles schema/);
  assert.match(report, /No Supabase Production SQL/);
});
