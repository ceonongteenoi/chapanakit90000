import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

const core = await read("supabase/migrations/20261129150434_v67_core_schema_and_rls.sql");
const audit = await read("supabase/migrations/20261129150551_v67_security_scope_audit_and_auth_triggers.sql");
const approval = await read("supabase/migrations/20261216031204_v10115_approval_guard_admin_takeover_audit_v2.sql");
const spec = await read("docs/v101-direct-api-write-boundary-audit.md");

function policyBlock(name, nextName) {
  const start = core.indexOf(name);
  const end = nextName ? core.indexOf(nextName, start + name.length) : core.length;
  assert.ok(start >= 0, `missing policy marker: ${name}`);
  assert.ok(end > start, `missing next policy marker: ${nextName}`);
  return core.slice(start, end);
}

test("authenticated table grants include direct UPDATE on operational records", () => {
  assert.match(core, /grant select,insert,update,delete on public\.v67_profiles,public\.v67_members,public\.v67_funds,[\s\S]*?public\.v67_notification_outbox to authenticated/);
  assert.match(spec, /table-level UPDATE grants are not column-level workflow controls/);
});

test("payment and expense policies authorize rows but do not declare column allowlists", () => {
  const payments = policyBlock("create policy v67_payments_update", "create policy v67_claims_read");
  const expenses = policyBlock("create policy v67_expenses_manage", "create policy v67_documents_read");
  assert.match(payments, /for update to authenticated/);
  assert.match(payments, /payments\.update/);
  assert.doesNotMatch(payments, /before update|column|payment_status\s*=/i);
  assert.match(expenses, /for all to authenticated/);
  assert.match(expenses, /'treasurer'/);
  assert.doesNotMatch(expenses, /before update|column|status\s*=/i);
});

test("claim and application update policies are row-scoped rather than transition allowlists", () => {
  const claims = policyBlock("create policy v67_claims_update", "create policy v67_claim_beneficiaries_read");
  const applications = policyBlock("create policy v67_applications_update", "create policy v67_payments_read");
  assert.match(claims, /for update to authenticated/);
  assert.doesNotMatch(claims, /old\\.claim_status|new\\.claim_status/i);
  assert.match(spec, /claim_status/);
  assert.match(applications, /applications\.update/);
  assert.match(applications, /for update to authenticated/);
  assert.doesNotMatch(applications, /before update|old\.status|new\.status/i);
});

test("approval trigger safeguards exist but approval schema is not enough to bind business payload", () => {
  assert.match(approval, /new\.requested_by = v_actor/);
  assert.match(approval, /old\.assigned_to is distinct from v_actor/);
  assert.match(approval, /Admin takeover requires a decision reason/);
  const start = core.indexOf("create table if not exists public.v67_approval_requests");
  const end = core.indexOf("create table if not exists public.v67_member_requests", start);
  const table = core.slice(start, end);
  assert.doesNotMatch(table, /payload_hash|expected_version|approved_payload/);
  assert.match(spec, /Bind any required approval to the exact entity, action, canonical payload hash, and expected version/);
});

test("row audit captures updates but is not a field-level authorization gate", () => {
  assert.match(audit, /create or replace function private\.v67_audit_row\(\)[\s\S]*?security definer/);
  assert.match(audit, /after insert or update or delete on public\.%I/);
  assert.match(audit, /insert into public\.v67_audit_events/);
  assert.match(spec, /The row audit trigger records updates; it does not itself reject unauthorized field transitions/);
});

test("required implementation blocks direct PostgREST bypass and preserves no-deploy boundary", () => {
  for (const phrase of [
    "Revoke authenticated direct UPDATE on protected columns",
    "Test direct PostgREST UPDATE attempts",
    "same database transaction",
    "immutable audit",
    "Keep welfare-fund behavior collection-only",
    "No SQL migration, RLS change, Supabase write, Edge Function deployment, Preview deployment, Production deployment, or merge",
  ]) assert.ok(spec.includes(phrase), phrase);
});
