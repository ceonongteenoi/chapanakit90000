import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const src = await readFile(new URL("../index.html", import.meta.url), "utf8");
const schema = await readFile(new URL("../supabase/migrations/20261129150434_v67_core_schema_and_rls.sql", import.meta.url), "utf8");
const doc = await readFile(new URL("../docs/V10198-fund-reconciliation-report-boundary.md", import.meta.url), "utf8");

function between(start, end) {
  const a = src.indexOf(start);
  assert.ok(a >= 0, "missing " + start);
  const b = src.indexOf(end, a);
  assert.ok(b > a, "missing end " + end);
  return src.slice(a, b);
}

const settled = between("function isSettledPayment(p)", "function finForFund(m,fundId)");
const balances = between("function fstat(f)", "function evaluate(m,dd,ck,fundId)");
const ledger = between("function ledgerAll()", "function ledgerRows()");
const ledgerTable = between("function ledgerTable()", "function arrearsView()");
const series = between("function series(n=12)", "function evaluate(m,dd,ck,fundId)");
const executive = between("V.executive=function()", "/* members */");
const adapter = between("const selectByTable={", "const data=await Promise.all(names.map");
const levyMap = between("const levies=d.v67_levy_rounds.map", "const setting=d.v67_app_settings.find");

test("settled predicates exclude voided and non-paid statuses", () => {
  assert.match(settled, /!p\.voided/);
  assert.match(settled, /p\.paymentStatus==null\|\|p\.paymentStatus==='paid'/);
  assert.match(settled, /!x\.voided/);
  assert.match(settled, /x\.status==null\|\|x\.status==='paid'/);
  assert.match(doc, /never fold them into settled receipts/);
});

test("fund balance is opening plus settled receipts minus settled expenses", () => {
  assert.match(balances, /function fstat\(f\)/);
  assert.match(balances, /f\.opening\+i-o/);
  assert.match(balances, /S\.funds\.filter\(f=>f\.active\)/);
  assert.match(doc, /unmapped rows receive a null fund ID/i);
});

test("ledger retains all rows but totals only settled rows", () => {
  assert.match(ledger, /S\.pays\.forEach/);
  assert.match(ledger, /S\.exps\.forEach/);
  assert.match(ledgerTable, /isSettledPayment\(r\.obj\)/);
  assert.match(ledgerTable, /isSettledExpense\(r\.obj\)/);
  assert.match(doc, /keeps pending\/refunded\/voided rows visible/);
});

test("12-month series is consolidated rather than fund-filtered", () => {
  assert.match(series, /S\.pays\.forEach/);
  assert.match(series, /S\.exps\.forEach/);
  assert.doesNotMatch(series, /fundId/);
});

test("executive tambon income uses member tambon attribution", () => {
  assert.match(executive, /const memberIds=new Set\(members\.map\(m=>m\.id\)\)/);
  assert.match(executive, /memberIds\.has\(p\.memberId\)/);
  assert.doesNotMatch(executive.match(/const income=sum\([\s\S]*?;\n/)?.[0] || "", /p\.fundId/);
  assert.match(doc, /grouped by the member's tambon/);
});

test("V67 projections include fund mapping diagnostics but omit levy-round fund_id", () => {
  const payment = adapter.match(/v67_payments:'([^']+)'/);
  const expense = adapter.match(/v67_expenses:'([^']+)'/);
  const round = adapter.match(/v67_levy_rounds:'([^']+)'/);
  assert.ok(payment && payment[1].includes("fund_id"));
  assert.ok(expense && expense[1].includes("fund_id"));
  assert.ok(round);
  assert.ok(!round[1].includes("fund_id"));
  assert.match(levyMap, /const levies=d\.v67_levy_rounds\.map/);
  assert.doesNotMatch(levyMap, /fundId:/);
  assert.match(doc, /falls back to the member's primary fund/);
});

test("normalized schema has explicit fund identity on levy rounds and payments", () => {
  const roundStart = schema.indexOf("create table if not exists public.v67_levy_rounds");
  const roundEnd = schema.indexOf("\n);", roundStart);
  const paymentStart = schema.indexOf("create table if not exists public.v67_payments");
  const paymentEnd = schema.indexOf("\n);", paymentStart);
  assert.ok(roundStart >= 0 && roundEnd > roundStart);
  assert.ok(paymentStart >= 0 && paymentEnd > paymentStart);
  assert.match(schema.slice(roundStart, roundEnd), /fund_id uuid references public\.v67_funds\(id\)/);
  assert.match(schema.slice(paymentStart, paymentEnd), /fund_id uuid references public\.v67_funds\(id\)/);
});

test("audit explicitly prohibits treating the report as a verified normalized ledger", () => {
  assert.match(doc, /not a live ledger reconciliation/);
  assert.match(doc, /Never add legacy KV and normalized rows together/);
  assert.match(doc, /No application runtime code, SQL migration/);
});
