import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const core = await readFile(new URL("../supabase/migrations/20261129150434_v67_core_schema_and_rls.sql", import.meta.url), "utf8");
const contract = await readFile(new URL("../docs/V10189-payment-proof-normalization-gap.md", import.meta.url), "utf8");

test("normalized payments have a transaction identity and no proof column in the base schema", () => {
  const start = core.indexOf("create table if not exists public.v67_payments");
  assert.ok(start >= 0);
  const end = core.indexOf("\n);", start);
  assert.ok(end > start);
  const table = core.slice(start, end);
  for (const column of ["id uuid primary key", "member_id uuid not null", "fund_id uuid", "payment_type text", "payment_status text"]) {
    assert.ok(table.includes(column), "missing payment column: " + column);
  }
  assert.doesNotMatch(table, /proof|storage_path|document_id/i);
});

test("normalized documents do not have a payment parent", () => {
  const start = core.indexOf("create table if not exists public.v67_documents");
  assert.ok(start >= 0);
  const end = core.indexOf("\n);", start);
  assert.ok(end > start);
  const table = core.slice(start, end);
  assert.doesNotMatch(table, /payment_id/);
  assert.match(table, /num_nonnulls\(member_id,application_id,claim_id\)=1/);
});

test("legacy payment proof is attached to payment records and uses the existing finance permission", () => {
  assert.match(html, /async function proofRead\(f\)/);
  assert.match(html, /if\(f\.size>9e5\)/);
  assert.match(html, /nw\.forEach\(p=>p\.proof=pr\)/);
  assert.match(html, /A\.proofSave=async d=>[\s\S]*?p\.proof=await proofRead\(el\.files\[0\]\)/);
  assert.match(html, /!need\('fin\.receive'\)/);
  assert.match(html, /const pr=p\.proof/);
});

test("payment proof flow does not write normalized document or payment tables directly", () => {
  const start = html.indexOf("/* แนบหลักฐานการชำระ */");
  assert.ok(start >= 0);
  const end = html.indexOf("/* นำเข้าข้อมูล:", start);
  assert.ok(end > start);
  const flow = html.slice(start, end);
  assert.doesNotMatch(flow, /\/rest\/v1\/v67_(documents|payments)/);
  assert.doesNotMatch(flow, /document_type/);
});

test("contract forbids incorrect parent substitution and records payment-parent design alternatives", () => {
  assert.match(contract, /not merely a member, application, or claim attachment/i);
  assert.match(contract, /Add payment_id/i);
  assert.match(contract, /dedicated payment_proofs relation/i);
  assert.match(contract, /No Production data/i);
});
