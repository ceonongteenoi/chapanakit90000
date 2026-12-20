import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const core = await readFile(new URL("../supabase/migrations/20261129150434_v67_core_schema_and_rls.sql", import.meta.url), "utf8");
const v70 = await readFile(new URL("../supabase/migrations/20261201023034_v70_scope_member_requests_and_document_uploads.sql", import.meta.url), "utf8");
const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const contract = await readFile(new URL("../docs/V10190-payment-proof-lifecycle-and-retention-contract.md", import.meta.url), "utf8");

function tableBody(source, tableName) {
  const start = source.indexOf(`create table if not exists public.${tableName}`);
  assert.ok(start >= 0, `missing table ${tableName}`);
  const end = source.indexOf("\\n);", start);
  assert.ok(end > start, `missing table terminator for ${tableName}`);
  return source.slice(start, end);
}

test("payment parent carries payment identity, member/fund and void/refund lifecycle fields", () => {
  const payments = tableBody(core, "v67_payments");
  for (const field of ["id uuid primary key", "member_id uuid not null", "fund_id uuid", "payment_status text", "voided_at", "void_reason"]) {
    assert.ok(payments.includes(field), `missing payment field ${field}`);
  }
  assert.doesNotMatch(payments, /proof|storage_path|document_id/i);
});

test("generic document parent set excludes payments and uses cascading parent FKs", () => {
  const docs = tableBody(core, "v67_documents");
  assert.match(docs, /member_id uuid references public\\.v67_members\\(id\\) on delete cascade/);
  assert.match(docs, /application_id uuid references public\\.v67_applications\\(id\\) on delete cascade/);
  assert.match(docs, /claim_id uuid references public\\.v67_claims\\(id\\) on delete cascade/);
  assert.match(docs, /num_nonnulls\\(member_id,application_id,claim_id\\)=1/);
  assert.doesNotMatch(docs, /payment_id/);
});

test("legacy proof attachment requires finance permission and blocks replacement", () => {
  assert.match(html, /A\\.proofSave=async d=>[\\s\\S]*?p\\.proof=await proofRead\\(el\\.files\\[0\\]\\)/);
  assert.match(html, /!need\\('fin\\.receive'\\)/);
  assert.match(html, /p\\.proof/);
});

test("contract requires version preservation, reconciliation, and payment-derived authorization", () => {
  assert.match(contract, /server-generated/);
  assert.match(contract, /payment's member, fund, and tambon/);
  assert.match(contract, /Superseded \/ retained/);
  assert.match(contract, /voided or refunded payment does not automatically make its evidence deletable/);
  assert.match(contract, /idempotency/);
  assert.match(contract, /Audit failure prevents a business operation/);
});

test("contract does not silently choose retention or member access policy", () => {
  assert.match(contract, /Decisions still required before implementation/);
  assert.match(contract, /should members be able to view their own payment evidence/i);
  assert.match(contract, /No schema option is approved/);
  assert.match(contract, /No Vercel Preview or deployment/);
});

test("V70 metadata insert policy remains a separate concern from Storage object authorization", () => {
  assert.match(v70, /v67_documents_insert/);
  assert.match(contract, /Storage object access must be tied to the payment metadata relationship/);
});
