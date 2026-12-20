import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const core = await readFile(new URL("supabase/migrations/20261129150434_v67_core_schema_and_rls.sql", root), "utf8");
const storage = await readFile(new URL("supabase/migrations/20261128042701_shared_auth_role_based_kv.sql", root), "utf8");
const audit = await readFile(new URL("docs/V10224-payment-proof-visibility-retention-audit.md", root), "utf8");

test("member payment-row visibility is not equivalent to proof-object authorization", () => {
  const profiles = core.slice(core.indexOf("create table if not exists public.v67_profiles"), core.indexOf("create table if not exists public.v67_funds"));
  const paymentRead = core.slice(core.indexOf("create policy v67_payments_read"), core.indexOf("create policy v67_payments_insert"));
  const documentRead = core.slice(core.indexOf("create policy v67_documents_read"), core.indexOf("create policy v67_documents_insert"));
  assert.match(profiles, /member_id uuid unique references public\.v67_members\(id\)/);
  assert.match(paymentRead, /member_id=private\.v67_profile_member\(\)/);
  assert.match(documentRead, /member_id=private\.v67_profile_member\(\)/);
  assert.doesNotMatch(core.slice(core.indexOf("create table if not exists public.v67_documents"), core.indexOf("create table if not exists public.v67_approval_requests")), /payment_id/);
  assert.match(audit, /does not prove that a member may read a payment-proof object/i);
});

test("Executive and Auditor row visibility does not establish proof Storage authorization", () => {
  const paymentRead = core.slice(core.indexOf("create policy v67_payments_read"), core.indexOf("create policy v67_payments_insert"));
  const documentRead = core.slice(core.indexOf("create policy v67_documents_read"), core.indexOf("create policy v67_documents_insert"));
  const storageRead = storage.slice(storage.indexOf("create policy docs_read"), storage.indexOf("create policy docs_insert"));
  assert.match(paymentRead, /'admin','executive','auditor'/);
  assert.match(documentRead, /'admin','executive','auditor'/);
  assert.match(storageRead, /'admin','treasurer','registrar','auditor'/);
  assert.doesNotMatch(storageRead, /'executive'/);
  const roleFn = storage.slice(storage.indexOf("create or replace function public.app_role"), storage.indexOf("revoke all on function public.app_role"));
  assert.match(roleFn, /auth\.jwt\(\)\s*->\s*'app_metadata'\s*->>\s*'app_role'/);
  assert.match(audit, /does not resolve the active v67_profiles row/i);
  assert.match(audit, /PostgreSQL row-read permission does not grant Storage object access/i);
});

test("void/refund state changes do not define proof retention or a complete refund event", () => {
  const payments = core.slice(core.indexOf("create table if not exists public.v67_payments"), core.indexOf("create table if not exists public.v67_claims"));
  assert.match(payments, /payment_status text not null default 'paid'\s+check \(payment_status in \('pending','paid','voided','refunded'\)\)/);
  assert.match(payments, /payment_status text not null default 'paid'\s+check \(payment_status in \('pending','paid','voided','refunded'\)\)/);
  assert.match(payments, /payment_status text not null default 'paid'\s+check \(payment_status in \('pending','paid','voided','refunded'\)\)/);
  assert.match(payments, /payment_status text not null default 'paid'\s+check \(payment_status in \('pending','paid','voided','refunded'\)\)/);
  assert.doesNotMatch(payments, /refunded_at|refunded_by|refund_reason/);
  assert.match(audit, /must not cascade-delete proof metadata/i);
  assert.match(audit, /No automatic deletion in the initial rollout/i);
});

test("replacement reason and retained-version behavior remain explicit decision gates", () => {
  assert.match(audit, /Require a non-empty reason for every replacement and correction/i);
  assert.match(audit, /This recommendation remains unapproved/i);
  assert.match(audit, /prior version/i);
});
