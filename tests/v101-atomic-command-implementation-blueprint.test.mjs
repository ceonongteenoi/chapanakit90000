import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

const ledger = await read("supabase/migrations/20261201042513_v70_sync_operations_ledger.sql");
const core = await read("supabase/migrations/20261129150434_v67_core_schema_and_rls.sql");
const approval = await read("supabase/migrations/20261216031204_v10115_approval_guard_admin_takeover_audit_v2.sql");
const audit = await read("supabase/migrations/20261129150551_v67_security_scope_audit_and_auth_triggers.sql");
const auditLock = await read("supabase/migrations/20261216032056_v10116_lock_audit_client_insert.sql");
const auditExec = await read("supabase/migrations/20261216032214_v10117_restrict_audit_trigger_function_execution.sql");
const donation = await read("supabase/migrations/20261201024835_v70_prepare_donations_and_adapter_schema.sql");
const paymentScope = await read("supabase/migrations/20261201024749_v70_validate_payment_fund_tambon_scope.sql");
const spec = await read("docs/v101-atomic-command-implementation-blueprint.md");

test("existing Sync ledger is unique per actor/key and is service-role only", () => {
  assert.match(ledger, /unique \(user_id, operation_key\)/);
  assert.match(ledger, /payload_hash text not null/);
  assert.match(ledger, /revoke all on table public\.v70_sync_operations from anon, authenticated/);
  assert.match(ledger, /grant all on table public\.v70_sync_operations to service_role/);
  assert.match(spec, /cannot insert\/update this ledger under the caller's normal grants/);
});

test("approval schema has no approved-payload hash or version binding", () => {
  const start = core.indexOf("create table if not exists public.v67_approval_requests");
  const end = core.indexOf("create table if not exists public.v67_member_requests", start);
  assert.ok(start >= 0 && end > start);
  const table = core.slice(start, end);
  assert.doesNotMatch(table, /payload_hash|expected_version|approved_payload/);
  assert.match(approval, /new\.requested_by = v_actor/);
  assert.match(approval, /old\.assigned_to is distinct from v_actor/);
  assert.match(approval, /Admin takeover requires a decision reason/);
  assert.match(spec, /A changed payload must make the request stale/);
});

test("audit row trigger appends within the row transaction and protects history", () => {
  assert.match(audit, /create or replace function private\.v67_audit_row\(\)[\s\S]*?security definer/);
  assert.match(audit, /insert into public\.v67_audit_events/);
  assert.match(audit, /perform pg_advisory_xact_lock/);
  assert.match(audit, /create trigger v67_audit_immutable before update or delete/);
  assert.match(auditLock, /revoke insert on table public\.v67_audit_events from authenticated/i);
  assert.match(auditExec, /revoke execute on function private\.v67_audit_row\(\) from public, anon, authenticated/i);
});

test("fund schema has no explicit many-to-many coverage mapping in the current core migration", () => {
  assert.match(core, /create table if not exists public\.v67_funds[\s\S]*?is_central boolean/);
  assert.doesNotMatch(core, /create table if not exists public\.v67_fund_tambons/);
  assert.match(paymentScope, /f\.is_central = true or f\.tambon_id = m\.tambon_id/);
  assert.match(spec, /Do not infer a fund's coverage/);
});

test("receipt constraints are not yet a per-fund allocator", () => {
  assert.match(core, /receipt_no text unique/);
  assert.match(donation, /receipt_no text,/);
  assert.doesNotMatch(donation, /unique\s*\(\s*fund_id\s*,\s*receipt_no\s*\)/i);
  assert.match(spec, /Do not change these constraints or allocate numbers/);
});

test("blueprint requires one transaction, replay protection, and direct-API bypass tests", () => {
  for (const phrase of [
    "same key + same canonical payload",
    "Lock the business row",
    "consume it exactly once",
    "roll back the approval decision",
    "direct PostgREST attempts cannot bypass protected transitions",
    "Admin broad access while preserving audit and self-approval prohibition",
  ]) assert.ok(spec.includes(phrase), phrase);
});

test("blueprint preserves welfare collection-only and prohibits unapproved deployment", () => {
  assert.match(spec, /Keep welfare-fund collection-only/);
  assert.match(spec, /does not authorize a schema migration, RLS change, function deployment/);
});
