import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const member = await readFile("supabase/functions/member-portal/index.ts", "utf8");
const admin = await readFile("supabase/functions/admin-users/index.ts", "utf8");
const manifest = await readFile("docs/V100.85-EDGE-FUNCTION-SOURCE-BASELINE.md", "utf8");

test("baseline manifest identifies deployed function versions and hashes", () => {
  assert.match(manifest, /member-portal \| 8 \| `35c468ed60dbdda2784c1d88ae76b10145c4178bc33bde17067893f4c077ce00`/);
  assert.match(manifest, /admin-users \| 5 \| `2ab5402d2893088999950452a5f53c6c5549d61020a34588f7de3bae7bc96858`/);
});

test("member portal baseline retains PBKDF2 PIN hashing", () => {
  assert.match(member, /PBKDF2/);
  assert.match(member, /310000/);
  assert.match(member, /pin_salt/);
  assert.match(member, /pin_hash/);
});

test("member portal baseline retains server-side member session checks", () => {
  assert.match(member, /getMemberSession/);
  assert.match(member, /revoked_at/);
  assert.match(member, /expires_at/);
  assert.match(member, /IDLE_MINUTES/);
});

test("admin endpoint authorizes from server-side app metadata", () => {
  assert.match(admin, /app_metadata\?\.app_role === 'admin'/);
  assert.match(admin, /app_metadata\?\.app_active === true/);
  assert.match(admin, /auth\.getUser\(token\)/);
});

test("admin endpoint preserves a final active administrator", () => {
  assert.match(admin, /otherActiveAdmins/);
  assert.match(admin, /ต้องเหลือผู้ดูแลระบบที่เปิดใช้งานอย่างน้อย 1 บัญชี/);
});

test("baseline documents known hardening gaps rather than claiming they are fixed", () => {
  assert.match(member, /Access-Control-Allow-Origin/);
  assert.match(admin, /Access-Control-Allow-Origin/);
  assert.match(manifest, /Exact source snapshot only/);
  assert.match(manifest, /distributed rate limiting/);
  assert.match(manifest, /explicit approval/);
});

test("source snapshots do not contain obvious committed Supabase secret tokens", () => {
  for (const [name, source] of [["member-portal", member], ["admin-users", admin]]) {
    assert.doesNotMatch(source, /sb_secret_[A-Za-z0-9_-]{20,}/, name);
    assert.doesNotMatch(source, /SUPABASE_SERVICE_ROLE_KEY\s*=\s*["'][^"']{20,}["']/, name);
  }
});
