import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const legacyStorage = await readFile(new URL("supabase/migrations/20261128042701_shared_auth_role_based_kv.sql", root), "utf8");
const core = await readFile(new URL("supabase/migrations/20261129150434_v67_core_schema_and_rls.sql", root), "utf8");
const seed = await readFile(new URL("supabase/migrations/20261129150514_v67_seed_funds_profiles_and_indexes.sql", root), "utf8");
const authTrigger = await readFile(new URL("supabase/migrations/20261129150551_v67_security_scope_audit_and_auth_triggers.sql", root), "utf8");
const v70 = await readFile(new URL("supabase/functions/v70-sync/index.ts", root), "utf8");
const html = await readFile(new URL("index.html", root), "utf8");
const audit = await readFile(new URL("docs/V10225-legacy-storage-role-revocation-audit.md", root), "utf8");

test("legacy Storage uses JWT app_metadata while V67 RLS resolves the active database profile", () => {
  assert.match(legacyStorage, /auth\\.jwt\\(\\)\\s*->\\s*'app_metadata'\\s*->>\\s*'app_role'/);
  assert.match(core, /create or replace function private\\.v67_profile_role\\(\\)[\\s\\S]*?from public\\.v67_profiles p[\\s\\S]*?p\\.user_id=\\(select auth\\.uid\\(\\)\\) and p\\.is_active=true/);
});

test("signup trigger seeds the profile once and does not act as a later role synchronizer", () => {
  assert.match(authTrigger, /new\\.raw_app_meta_data->>'app_role'/);
  assert.match(authTrigger, /on conflict\\(user_id\\) do nothing/);
  assert.match(authTrigger, /after insert on auth\\.users/);
  assert.match(seed, /u\\.raw_app_meta_data->>'app_role'/);
  assert.match(seed, /on conflict\\(user_id\\) do update set[\\s\\S]*?app_role=excluded\\.app_role/);
});

test("V70 Sync verifies Auth identity and checks the current active V67 profile", () => {
  assert.match(v70, /admin\\.auth\\.getUser\\(token\\)/);
  assert.match(v70, /from\\("v67_profiles"\\)[\\s\\S]*?eq\\("user_id", actor\\.id\\)/);
  assert.match(v70, /profile\\.is_active !== true/);
  assert.match(v70, /select\\("user_id,app_role,is_active,tambon_id"\\)/);
});

test("browser account-management caller uses the dedicated deployed user-admin function", () => {
  assert.match(html, /functions\\/v1\\/v67-user-admin/);
  assert.match(html, /uaRequest\\('update',d\\)/);
  assert.match(html, /ผู้ใช้ต้องเข้าสู่ระบบใหม่/);
  assert.match(audit, /The deployed function source is not checked into this repository branch/);
});

test("V102.25 records the deployed role-downgrade mismatch, legacy endpoints, and safe normalized-proof boundary", () => {
  assert.match(audit, /version 9/);
  assert.match(audit, /staff-admin.{0,30}\\|\\s*3/);
  assert.match(audit, /admin-users.{0,30}\\|\\s*5/);
  assert.match(audit, /reverse mismatch risk/);
  assert.match(audit, /no current caller reference to .staff-admin. or .admin-users./i);
  assert.match(audit, /does \\*\\*not\\*\\* write[\\s\\S]{0,20}app_metadata\\.app_role/);
  assert.match(audit, /A role-only downgrade does not request global sign-out/i);
  assert.match(audit, /current database[\\s\\S]{0,30}app_role/);
  assert.match(audit, /Do not use the legacy \`docs\` bucket/);
  assert.match(audit, /NO-GO for Production/);
});
