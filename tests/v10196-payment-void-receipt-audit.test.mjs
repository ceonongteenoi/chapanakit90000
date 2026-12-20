import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const src = await readFile(new URL("../index.html", import.meta.url), "utf8");
const schema = await readFile(new URL("../supabase/migrations/20261129150434_v67_core_schema_and_rls.sql", import.meta.url), "utf8");
const doc = await readFile(new URL("../docs/V10196-payment-void-receipt-audit.md", import.meta.url), "utf8");
function between(start, end) {
  const a = src.indexOf(start);
  assert.ok(a >= 0, "missing " + start);
  const b = src.indexOf(end, a);
  assert.ok(b > a, "missing end " + end);
  return src.slice(a, b);
}
const projection = between("const selectByTable={", "const data=await Promise.all(names.map");
const mapping = between("const pays=d.v67_payments.map", "const claims=d.v67_claims.map");
const voidHandler = between("A.voidRow=d=>", "A.receipt=d=>");
const settled = between("function isSettledPayment", "function isSettledExpense");
const receiptRenderer = between("function receipt(p){", "A.remind=d=>");

test("normalized payment schema has explicit void metadata and distinct statuses", () => {
  const start = schema.toLowerCase().indexOf("create table if not exists public.v67_payments");
  assert.ok(start >= 0, "v67_payments table definition missing");
  const end = schema.indexOf("\n);", start);
  assert.ok(end > start, "v67_payments table definition end missing");
  const block = schema.slice(start, end);
  assert.ok(block.includes("payment_status text not null"));
  assert.ok(block.includes("'pending','paid','voided','refunded'"));
  assert.ok(block.includes("voided_at timestamptz"));
  assert.ok(block.includes("voided_by uuid"));
  assert.ok(block.includes("void_reason text"));
});
test("V67 payment projection currently omits normalized void metadata", () => {
  const line = projection.match(/v67_payments:'([^']+)'/);
  assert.ok(line, "payment projection missing");
  assert.match(line[1], /payment_status/);
  assert.doesNotMatch(line[1], /voided_at|voided_by|void_reason/);
  assert.match(doc, /omits all three void metadata columns/);
});
test("normalized mapping derives voided status but does not map void metadata", () => {
  assert.match(mapping, /voided:p\.payment_status==='voided'/);
  assert.doesNotMatch(mapping, /voidReason:|voidBy:|voidAt:/);
});
test("legacy void flow records reason actor time and audit", () => {
  assert.match(voidHandler, /o\.voided=true/);
  assert.match(voidHandler, /o\.voidReason=r/);
  assert.match(voidHandler, /o\.voidBy=sess\.username/);
  assert.match(voidHandler, /o\.voidAt=isoNow\(\)/);
  assert.match(voidHandler, /audit\('fin\.void'/);
  assert.match(voidHandler, /save\(\)/);
});
test("voided payments are excluded from settled totals and print controls", () => {
  assert.match(settled, /!p\.voided/);
  assert.match(src, /isSettledPayment\(r\.obj\)/);
  assert.match(receiptRenderer, /p\.voided\?/);
});
test("contract requires preserving receipt identity and void/refund history", () => {
  assert.match(doc, /must not be treated as settled/);
  assert.match(doc, /Do not silently regenerate a new receipt number/);
  assert.match(doc, /Refund is not the same as void/);
  assert.match(doc, /Never hard-delete a payment/);
  assert.match(doc, /does not change SQL, RLS/);
});
