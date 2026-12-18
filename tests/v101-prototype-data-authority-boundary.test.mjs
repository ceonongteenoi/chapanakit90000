import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const spec = await readFile(new URL("../docs/v101-prototype-data-authority-boundary.md", import.meta.url), "utf8");

test("historical F1-F5 prototype arrays are explicitly non-authoritative", () => {
  assert.match(spec, /hard-coded sample fund arrays \(including F1–F5\)/);
  assert.match(spec, /not an authoritative fund register/);
  assert.match(spec, /Never infer a database `fund_id` from a prototype label such as F1–F5/);
});

test("receipt artwork is not treated as proof of issued transactions or numbering", () => {
  assert.match(spec, /not a source ledger/);
  assert.match(spec, /authoritative receipt-number sequence or reset point/);
  assert.match(spec, /Do not copy example names, member numbers, amounts, dates, receipt numbers, or totals/);
});

test("historical financial records must never be renumbered", () => {
  assert.match(spec, /never renumber or rewrite historical receipts/);
});

test("welfare remains collection-only and is not promoted to an application target", () => {
  assert.match(spec, /welfare fund remains collection-only for application purposes/);
});

test("production writes remain blocked until authoritative evidence and safety gates exist", () => {
  assert.match(spec, /No production fund mapping, receipt allocator, or application write path may be enabled from prototype evidence alone/);
  assert.match(spec, /authorization, privacy, idempotency, and atomicity gates/);
});
