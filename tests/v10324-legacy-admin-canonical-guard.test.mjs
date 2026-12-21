import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const adminUsers = readFileSync(new URL("../supabase/functions/admin-users/index.ts", import.meta.url), "utf8");
const staffAdmin = readFileSync(new URL("../supabase/functions/staff-admin/index.ts", import.meta.url), "utf8");

test("admin-users derives caller authority from exactly one active canonical profile", () => {
  assert.match(adminUsers, /auth\.getUser\(token\)/);
  assert.match(adminUsers, /from\('v67_profiles'\)/);
  assert.match(adminUsers, /select\('user_id,app_role,is_active'\)/);
  assert.match(adminUsers, /callerProfiles\.length !== 1/);
  assert.match(adminUsers, /callerProfile\.app_role !== 'admin'/);
  assert.match(adminUsers, /callerProfile\.is_active !== true/);
  assert.doesNotMatch(adminUsers, /if\s*\(!isActiveAdmin\(me\)\)/);
});

test("staff-admin derives caller authority from exactly one active canonical profile", () => {
  assert.match(staffAdmin, /auth\.getUser\(token\)/);
  assert.match(staffAdmin, /from\("v67_profiles"\)/);
  assert.match(staffAdmin, /select\("user_id,app_role,is_active"\)/);
  assert.match(staffAdmin, /callerProfiles\.length !== 1/);
  assert.match(staffAdmin, /callerProfile\.app_role !== "admin"/);
  assert.match(staffAdmin, /callerProfile\.is_active !== true/);
  assert.doesNotMatch(staffAdmin, /callerMeta\.app_role !== "admin"/);
  assert.doesNotMatch(staffAdmin, /callerMeta\.app_active !== true/);
});

test("authorization dependency errors fail closed rather than falling back to app_metadata", () => {
  assert.match(adminUsers, /callerProfileError\).*return fail\('ไม่สามารถตรวจสอบสิทธิ์ผู้ดูแลระบบได้', 503\)/);
  assert.match(staffAdmin, /callerProfileError\)\s*\{\s*return reply\(503/);
});
