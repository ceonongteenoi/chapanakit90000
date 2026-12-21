import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const report = readFileSync(new URL("../docs/V10329-v67-profile-write-authority-audit.md", import.meta.url), "utf8");
const v67 = readFileSync(new URL("../supabase/deployed-source-snapshots/2026-12-21/v67-user-admin/index.ts", import.meta.url), "utf8");
const admin = readFileSync(new URL("../supabase/deployed-source-snapshots/2026-12-21/admin-users/index.ts", import.meta.url), "utf8");
const staff = readFileSync(new URL("../supabase/deployed-source-snapshots/2026-12-21/staff-admin/index.ts", import.meta.url), "utf8");

test("audit records live grants and direct Admin RLS DML as an atomic-command bypass", () => {
  assert.match(report, /authenticated: SELECT, INSERT, UPDATE, DELETE/);
  assert.match(report, /INSERT: Admin/);
  assert.match(report, /UPDATE: Admin in USING and Admin in WITH CHECK/);
  assert.match(report, /DELETE: Admin/);
  assert.match(report, /Data API exposure includes this table/);
});

test("canonical deployed Edge Function is a service-role profile writer", () => {
  assert.match(v67, /createClient\(url,serviceKey/);
  assert.match(v67, /admin\.from\("v67_profiles"\)\s*\.update\(patch\)/);
  assert.match(v67, /select\("user_id"\s*,\s*\{count:"exact",head:true\}\)/);
  assert.match(report, /Admin count and target update are separate requests/);
});

test("legacy deployed endpoints are separately identified as Auth metadata-only writers", () => {
  assert.match(admin, /app_metadata\?\.app_role === 'admin'/);
  assert.match(staff, /callerMeta\.app_role !== "admin"/);
  assert.doesNotMatch(admin, /from\(['"]v67_profiles['"]\)/);
  assert.doesNotMatch(staff, /from\(['"]v67_profiles['"]\)/);
});

test("audit records no version or transition ledger and preserves auth provisioning trigger", () => {
  assert.match(report, /No version\/row-version column exists/);
  assert.match(report, /No staff-role transition operation\/ledger table exists/);
  assert.match(report, /private\.v67_handle_new_user/);
  assert.match(report, /No SQL DDL\/DML/);
});

test("V103.27 disposable prototype is not represented as production parity", () => {
  assert.match(report, /V103\.27 is necessary test evidence but not a production release gate/);
  assert.match(report, /does not:[\\s\\S]*reproduce the live v67_profiles table grants/);
});
