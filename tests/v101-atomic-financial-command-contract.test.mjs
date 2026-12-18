import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const spec = await readFile(new URL("../docs/v101-atomic-financial-command-contract.md", import.meta.url), "utf8");
const sync = await readFile(new URL("../supabase/functions/v70-sync/index.ts", import.meta.url), "utf8");
const approvalMigration = await readFile(new URL("../supabase/migrations/20261216031204_v10115_approval_guard_admin_takeover_audit_v2.sql", import.meta.url), "utf8");
const coreMigration = await readFile(new URL("../supabase/migrations/20261129150434_v67_core_schema_and_rls.sql", import.meta.url), "utf8");

test("atomic contract covers idempotency, payload binding, row locking, rollback and replay", () => {
  for (const phrase of [
    "unique `(actor_id, operation_key)`",
    "canonical payload hash",
    "SELECT ... FOR UPDATE",
    "same key and same payload",
    "full rollback",
    "expected_version",
    "Network loss after commit",
  ]) assert.ok(spec.includes(phrase), phrase);
});

test("atomic contract requires approval to be bound to the exact business payload", () => {
  assert.match(spec, /approved-payload hash\/version/);
  assert.match(spec, /A request must become stale if the underlying business payload\/version changes/);
  assert.match(coreMigration, /create table if not exists public\.v67_approval_requests/);
  assert.doesNotMatch(coreMigration.slice(coreMigration.indexOf("create table if not exists public.v67_approval_requests"), coreMigration.indexOf("create table if not exists public.v67_member_requests")), /payload_hash|expected_version/);
});

test("current Sync remains a split ledger and business-write flow, not an atomic transaction", () => {
  assert.match(sync, /from\("v70_sync_operations"\)\.insert/);
  assert.match(sync, /userDb\.from\(table\)\.insert/);
  assert.match(sync, /userDb\.from\(table\)\.update/);
  assert.match(spec, /separate transactions/);
});

test("approval database guard baseline still enforces self-approval and assigned approver", () => {
  assert.match(approvalMigration, /new\.requested_by = v_actor/);
  assert.match(approvalMigration, /private\.v67_has_permission\('approvals\.decide'\)/);
  assert.match(approvalMigration, /old\.assigned_to is distinct from v_actor/);
  assert.match(approvalMigration, /Admin takeover requires a decision reason/);
});

test("contract prohibits service-role business writes and preserves caller RLS", () => {
  assert.match(spec, /Prefer a `SECURITY INVOKER` database function/);
  assert.match(spec, /Do not expose service-role credentials to the browser/);
  assert.match(spec, /Do not introduce `SECURITY DEFINER` as a shortcut/);
});

test("no schema or deployment change is part of this design-only contract", () => {
  assert.match(spec, /No schema or migration added in this PR/);
  assert.match(spec, /No Vercel Preview, Merge, or Production deployment/);
});
