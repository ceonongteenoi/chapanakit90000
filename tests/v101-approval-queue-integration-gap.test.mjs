import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const migration = await readFile(new URL("../supabase/migrations/20261216031204_v10115_approval_guard_admin_takeover_audit_v2.sql", import.meta.url), "utf8");
const sync = await readFile(new URL("../supabase/functions/v70-sync/index.ts", import.meta.url), "utf8");
const html = await readFile(new URL("../index.html", import.meta.url), "utf8");

test("approval database trigger preserves authenticated requester and pending-only creation", () => {
  assert.match(migration, /new\.requested_by is distinct from v_actor/);
  assert.match(migration, /new\.status <> 'pending' or new\.decided_by is not null or new\.decided_at is not null/);
});

test("approval database trigger blocks self-approval and requires effective decision permission", () => {
  assert.match(migration, /new\.requested_by = v_actor/);
  assert.match(migration, /private\.v67_has_permission\('approvals\.decide'\)/);
  assert.match(migration, /old\.assigned_to is distinct from v_actor/);
  assert.match(migration, /Admin takeover requires a decision reason/);
});

test("approval decision attribution is database-stamped and approval rows cannot be deleted through workflow", () => {
  assert.match(migration, /new\.decided_by := v_actor/);
  assert.match(migration, /new\.decided_at := clock_timestamp\(\)/);
  assert.match(migration, /revoke delete on table public\.v67_approval_requests from authenticated/);
});

test("generic financial Sync does not expose approval requests as an ordinary CRUD entity", () => {
  const tableMap = sync.slice(sync.indexOf("const TABLES:"), sync.indexOf("const ALLOWED_STATUS:"));
  assert.doesNotMatch(tableMap, /approval_request/);
  assert.match(sync, /entity === "expense"/);
  assert.match(sync, /entity === "claim"/);
  assert.match(sync, /entity === "payment"/);
  assert.match(sync, /writePayload\.approved_by = actor\.id/);
  assert.match(sync, /writePayload\.paid_by = actor\.id/);
});

test("frontend approval request presence is not mistaken for an enabled financial approval workflow", () => {
  assert.match(html, /v67_approval_requests/);
  assert.match(html, /หน้าระบบยังไม่เรียกเส้นทางเขียนข้อมูล/);
  assert.match(html, /V67Adapter ยังคงเป็น read-only/);
  assert.equal((html.match(/v70SyncRequest\(/g) || []).length, 1,
    "only the Sync transport declaration exists; no business form may claim an active approval write path");
});
