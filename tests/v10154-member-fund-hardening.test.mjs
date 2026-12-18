import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const migration = await readFile(new URL("../supabase/migrations/20261218090000_v10154_harden_member_fund_relationships.sql", import.meta.url), "utf8");

test("ordinary authenticated updates are limited to lifecycle fields", () => {
  assert.match(migration, /revoke update on table public\.v67_member_funds from authenticated/i);
  assert.match(migration, /grant update \(status, joined_at\) on table public\.v67_member_funds to authenticated/i);
  assert.match(migration, /member_id is distinct from old\.member_id/i);
  assert.match(migration, /fund_id is distinct from old\.fund_id/i);
});

test("new links and reactivation require an active fund", () => {
  assert.match(migration, /tg_op = 'INSERT'[\s\S]*?new\.status = 'active'/i);
  assert.match(migration, /v_fund_active is distinct from true/i);
  assert.match(migration, /using errcode = '23514'/i);
});

test("authenticated hard delete is revoked and the delete policy removed", () => {
  assert.match(migration, /revoke delete on table public\.v67_member_funds from authenticated/i);
  assert.match(migration, /drop policy if exists v67_member_funds_delete/i);
});

test("insert, update and delete are covered by the existing transaction-bound audit trigger", () => {
  assert.match(migration, /after insert or update or delete on public\.v67_member_funds/i);
  assert.match(migration, /execute function private\.v67_audit_row\(\)/i);
  assert.match(migration, /begin;[\s\S]*commit;/i);
});

test("migration does not widen central-fund or Treasurer permissions", () => {
  assert.doesNotMatch(migration, /create policy/i);
  assert.doesNotMatch(migration, /grant .* on public\.v67_member_funds to service_role/i);
});
