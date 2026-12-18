import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const migration = await readFile(new URL("../supabase/migrations/20261218091500_v10155_admin_member_fund_correction.sql", import.meta.url), "utf8");

test("only an active Admin can use the correction RPC", () => {
  assert.match(migration, /private\.v67_profile_role\(\) is distinct from 'admin'/i);
  assert.match(migration, /revoke all on function public\.v67_admin_correct_member_fund_relationship[\s\S]*from public, anon/i);
  assert.match(migration, /grant execute on function public\.v67_admin_correct_member_fund_relationship[\s\S]*to authenticated/i);
});

test("correction requires optimistic expected identity and a meaningful reason", () => {
  assert.match(migration, /p_expected_member_id uuid/i);
  assert.match(migration, /p_expected_fund_id uuid/i);
  assert.match(migration, /char_length\(v_reason\) < 10/i);
  assert.match(migration, /using errcode = '40001'/i);
});

test("identity guard permits changes only in the Admin correction context", () => {
  assert.match(migration, /app\.v67_member_fund_correction_reason/i);
  assert.match(migration, /private\.v67_profile_role\(\) is distinct from 'admin'/i);
  assert.match(migration, /audited Admin correction command/i);
});

test("the reason-bearing command audit is appended in the same transaction", () => {
  assert.match(migration, /perform pg_advisory_xact_lock\(hashtext\('v67_audit_chain'\)\)/i);
  assert.match(migration, /'admin_identity_correction', true/i);
  assert.match(migration, /'reason', v_reason/i);
  assert.match(migration, /action, entity_type, entity_id/i);
  assert.match(migration, /ADMIN_CORRECT/i);
});
