import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const memberPath = "supabase/functions/member-portal/index.ts";
const sqlPath = "supabase/proposals/v10087_record_member_pin_attempt.sql";

test("member portal delegates PIN counter changes to the atomic RPC", async () => {
  const source = await readFile(memberPath, "utf8");
  assert.match(source, /rpc\(["']record_member_pin_attempt["']/);
  assert.match(source, /p_member_id:\s*memberId/);
  assert.match(source, /p_pin_valid:\s*pinValid/);
  const verifier = source.split("async function verifyPin")[1].split("\n}\n\nDeno.serve")[0];
  assert.ok(verifier, "verifyPin implementation must be present");
  assert.doesNotMatch(verifier, /\.update\(/);
  // Explicit PIN replacement still resets the counter as part of credential rotation.
  assert.match(source, /failed_attempts:0,locked_until:null,pin_updated_at/);
});

test("SQL uses one row update and limits execution to service_role", async () => {
  const sql = await readFile(sqlPath, "utf8");
  assert.match(sql, /update public\.v67_member_portal_credentials as c/i);
  assert.match(sql, /least\(coalesce\(c\.failed_attempts, 0\) \+ 1, 5\)/i);
  assert.match(sql, /interval '15 minutes'/i);
  assert.match(sql, /for update/i);
  assert.match(sql, /security invoker/i);
  assert.match(sql, /revoke all on function[\s\S]*from public, anon, authenticated/i);
  assert.match(sql, /grant execute on function[\s\S]*to service_role/i);
  assert.equal((sql.match(/\bupdate public\.v67_member_portal_credentials\b/gi) || []).length, 1);
});

test("atomic counter contract preserves the five-failure lockout threshold", async () => {
  // Model the expected serialized row transition. This is a contract test,
  // not a substitute for the required isolated-PostgreSQL concurrency test.
  let failures = 0;
  let lockedUntil = 0;
  const now = 1_000_000;
  const record = (valid) => {
    if (lockedUntil > now) return { accepted: false, locked: true };
    if (valid) {
      failures = 0;
      lockedUntil = 0;
      return { accepted: true, locked: false };
    }
    failures = lockedUntil && lockedUntil <= now ? 1 : Math.min(failures + 1, 5);
    lockedUntil = failures >= 5 ? now + 15 * 60_000 : 0;
    return { accepted: false, locked: lockedUntil > now };
  };
  for (let i = 0; i < 4; i++) assert.equal(record(false).locked, false);
  const fifth = record(false);
  assert.equal(fifth.locked, true);
  assert.equal(record(false).locked, true);
  assert.equal(record(true).accepted, false);
});
