import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const core = await readFile(new URL("supabase/migrations/20261129150434_v67_core_schema_and_rls.sql", root), "utf8");
const ledger = await readFile(new URL("supabase/migrations/20261201042513_v70_sync_operations_ledger.sql", root), "utf8");
const contract = await readFile(new URL("docs/V10210-payment-proof-normalized-design-contract.md", root), "utf8");
const readiness = await readFile(new URL("docs/V10211-payment-proof-test-implementation-readiness.md", root), "utf8");

function tableBody(sql, tableName) {
  const pattern = "create table if not exists public\\." + tableName + "\\s*\\(([\\s\\S]*?)\\n\\);";
  const match = sql.match(new RegExp(pattern, "i"));
  assert.ok(match, "Could not locate public." + tableName + " definition");
  return match[1];
}

test("payment parent has stable UUID and required member relationship", () => {
  const payments = tableBody(core, "v67_payments");
  assert.match(payments, /id uuid primary key/i);
  assert.match(payments, /member_id uuid not null references public\.v67_members\(id\)/i);
  assert.match(payments, /fund_id uuid references public\.v67_funds\(id\)/i);
  assert.match(payments, /payment_status text[\s\S]*pending[\s\S]*paid[\s\S]*voided[\s\S]*refunded/i);
});

test("legacy normalized documents do not silently accept a payment parent", () => {
  const documents = tableBody(core, "v67_documents");
  assert.match(documents, /member_id uuid references public\.v67_members\(id\)/i);
  assert.match(documents, /application_id uuid references public\.v67_applications\(id\)/i);
  assert.match(documents, /claim_id uuid references public\.v67_claims\(id\)/i);
  assert.match(documents, /num_nonnulls\(member_id,application_id,claim_id\)=1/i);
  assert.doesNotMatch(documents, /payment_id/i);
});

test("fund and profile definitions contain the scope inputs required by the contract", () => {
  const funds = tableBody(core, "v67_funds");
  const profiles = tableBody(core, "v67_profiles");
  assert.match(funds, /tambon_id uuid references public\.v67_tambons\(id\)/i);
  assert.match(funds, /is_central boolean not null/i);
  assert.match(profiles, /app_role text not null[\s\S]*admin[\s\S]*treasurer[\s\S]*collector/i);
  assert.match(profiles, /permission_overrides jsonb not null/i);
  assert.match(profiles, /is_active boolean not null/i);
});

test("idempotency ledger is server-only and actor-bound", () => {
  assert.match(ledger, /user_id uuid not null references auth\.users\(id\)/i);
  assert.ok(ledger.includes("create table public.v70_sync_operations"));
  assert.ok(ledger.includes("constraint v70_sync_operations_user_key_unique unique (user_id, operation_key)"));
  assert.match(ledger, /unique \(user_id, operation_key\)/i);
  assert.match(ledger, /payload_hash text not null/i);
  assert.match(ledger, /revoke all on table public\.v70_sync_operations from anon, authenticated/i);
  assert.match(ledger, /grant all on table public\.v70_sync_operations to service_role/i);
});

test("design and readiness documents preserve unresolved business decisions", () => {
  const combined = (contract + "\\n" + readiness).toLowerCase();
  for (const phrase of ["resolved — option a", "jpeg, png, webp, and pdf only", "collectors may upload/replace", "members will ever be allowed", "retention after payment void/refund"]) {
    assert.ok(combined.includes(phrase), "Missing unresolved decision: " + phrase);
  }
  assert.match(combined, /resolved — one current proof with retained versions/i);
  assert.match(combined, /option a/i);
});

test("readiness document separates PostgreSQL from Supabase integration guarantees", () => {
  assert.match(readiness, /not a full Supabase stack/i);
  assert.match(readiness, /Storage policies/i);
  assert.match(readiness, /GoTrue/i);
  assert.match(readiness, /PostgREST/i);
  assert.match(readiness, /signed URL/i);
});

test("readiness contract does not authorize production rollout or claim passing tests", () => {
  assert.match(readiness, /No tests are claimed as passed/i);
  assert.match(readiness, /NO-GO/i);
  assert.match(readiness, /No SQL migration, Edge Function, Storage policy\/configuration/i);
});
