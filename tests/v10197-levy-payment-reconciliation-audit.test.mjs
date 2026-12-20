import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const src = await readFile(new URL("../index.html", import.meta.url), "utf8");
const schema = await readFile(new URL("../supabase/migrations/20261129150434_v67_core_schema_and_rls.sql", import.meta.url), "utf8");
const edge = await readFile(new URL("../supabase/functions/v70-sync/index.ts", import.meta.url), "utf8");
const doc = await readFile(new URL("../docs/V10197-levy-payment-reconciliation-audit.md", import.meta.url), "utf8");

function tableBlock(name) {
  const start = schema.toLowerCase().indexOf("create table if not exists public." + name);
  assert.ok(start >= 0, name + " table definition missing");
  const end = schema.indexOf("\n);", start);
  assert.ok(end > start, name + " table definition end missing");
  return schema.slice(start, end);
}
function between(source, start, end) {
  const a = source.indexOf(start);
  assert.ok(a >= 0, "missing " + start);
  const b = source.indexOf(end, a);
  assert.ok(b > a, "missing end " + end);
  return source.slice(a, b);
}

const rounds = tableBlock("v67_levy_rounds");
const items = tableBlock("v67_levy_items");
const payments = tableBlock("v67_payments");
const projections = between(src, "const selectByTable={", "const data=await Promise.all(names.map");
const edgeTables = between(edge, "const TABLES:", "const ALLOWED_STATUS:");

test("levy round schema carries fund and claim identity", () => {
  assert.ok(rounds.includes("fund_id uuid references public.v67_funds(id)"));
  assert.ok(rounds.includes("claim_id uuid references public.v67_claims(id)"));
  assert.ok(rounds.includes("round_no text unique"));
});
test("levy item prevents duplicate member rows within a round", () => {
  assert.ok(items.includes("unique(levy_round_id,member_id)"));
  assert.ok(items.includes("payment_id uuid references public.v67_payments(id)"));
});
test("levy payment link has no unique payment allocation constraint in current schema", () => {
  assert.ok(!/unique\s*\(\s*payment_id\s*\)/i.test(items));
  assert.match(doc, /has no unique constraint in the reviewed table definition/);
});
test("frontend levy-round projection omits fund_id", () => {
  const line = projections.match(/v67_levy_rounds:'([^']+)'/);
  assert.ok(line, "levy-round projection missing");
  assert.ok(line[1].includes("claim_id"));
  assert.ok(!line[1].includes("fund_id"));
  const itemLine = projections.match(/v67_levy_items:'([^']+)'/);
  assert.ok(itemLine, "levy-item projection missing");
  assert.ok(itemLine[1].includes("payment_id"));
});
test("generic sync entity allowlist has no levy round or item writer", () => {
  assert.ok(edgeTables.includes("payment:"));
  assert.ok(edgeTables.includes("member_fund:"));
  assert.ok(!edgeTables.includes("levy_round:"));
  assert.ok(!edgeTables.includes("levy_item:"));
});
test("receipt uniqueness is global and does not define period duplicate protection", () => {
  assert.ok(payments.includes("receipt_no text unique"));
  assert.ok(payments.includes("payment_period text"));
  assert.ok(!/unique\s*\([^)]*payment_period/i.test(payments));
});
test("reconciliation contract requires atomic allocation and reversal history", () => {
  assert.match(doc, /enforced atomically at the database command boundary/);
  assert.match(doc, /voided\/refunded payments must not leave the item marked paid/);
  assert.match(doc, /No hard deletion or receipt-number regeneration/);
  assert.match(doc, /not implemented/);
});
