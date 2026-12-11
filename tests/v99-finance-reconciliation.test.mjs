import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const match = html.match(/function buildFinanceReconciliation\(input\)\{[\s\S]*?\n\}\n\/\* finance \*\//);
assert.ok(match, "finance reconciliation helper must exist in the app");
const source = match[0].replace(/\n\/\* finance \*\/$/, "") + "\nbuildFinanceReconciliation";
const buildFinanceReconciliation = vm.runInNewContext(source);

const base = {
  funds: [{ id: "F1", name: "กองทุนหนึ่ง" }, { id: "F2", name: "กองทุนสอง" }],
  members: [{ id: "M1" }],
  month: "2026-12",
  fundId: ""
};

test("calculates selected-month active income and expenses while excluding voided records", () => {
  const result = buildFinanceReconciliation({
    ...base,
    payments: [
      { id: "P1", no: "R-1", date: "2026-12-02", fundId: "F1", memberId: "M1", amount: 500, voided: false },
      { id: "P2", no: "R-2", date: "2026-11-30", fundId: "F1", memberId: "M1", amount: 900, voided: false },
      { id: "P3", no: "R-3", date: "2026-12-03", fundId: "F1", memberId: "M1", amount: 100, voided: true }
    ],
    expenses: [
      { id: "E1", no: "E-1", date: "2026-12-04", fundId: "F1", amount: 120, payee: "ร้านค้า", voided: false }
    ]
  });
  assert.equal(result.summary.income, 500);
  assert.equal(result.summary.expense, 120);
  assert.equal(result.summary.net, 380);
  assert.equal(result.summary.paymentCount, 1);
  assert.equal(result.summary.expenseCount, 1);
  assert.equal(result.anomalies.length, 0);
  assert.equal(result.totals[0].fundId, "F1");
});

test("flags duplicate receipts and malformed payment/expense fields without modifying records", () => {
  const payments = [
    { id: "P1", no: "DUP-1", date: "2026-12-01", fundId: "F1", memberId: "M1", amount: 200, voided: false },
    { id: "P2", no: "DUP-1", date: "2026-12-01", fundId: "F1", memberId: "M1", amount: 200, voided: false },
    { id: "P3", no: "", date: "2026-12-40", fundId: "MISSING", memberId: "MISSING", amount: 0, voided: false }
  ];
  const expenses = [
    { id: "E1", no: "", date: "2026-12-01", fundId: "MISSING", amount: -5, payee: "", voided: false }
  ];
  const before = JSON.stringify({ payments, expenses });
  const result = buildFinanceReconciliation({ ...base, payments, expenses });
  const reasons = result.anomalies.map(x => x.reason);
  assert.ok(reasons.some(x => x.includes("เลขที่ใบเสร็จซ้ำ")));
  assert.ok(reasons.some(x => x.includes("ไม่มีเลขที่ใบเสร็จ")));
  assert.ok(reasons.some(x => x.includes("วันที่ไม่ถูกต้อง")));
  assert.ok(reasons.some(x => x.includes("จำนวนเงินไม่ถูกต้อง")));
  assert.ok(reasons.some(x => x.includes("ไม่พบกองทุน")));
  assert.ok(reasons.some(x => x.includes("ไม่พบสมาชิก")));
  assert.ok(reasons.some(x => x.includes("ไม่มีชื่อผู้รับเงิน")));
  assert.equal(JSON.stringify({ payments, expenses }), before);
});

test("fund filter scopes totals and anomaly checks to the selected fund", () => {
  const result = buildFinanceReconciliation({
    ...base,
    fundId: "F2",
    payments: [
      { id: "P1", no: "R-1", date: "2026-12-01", fundId: "F1", amount: 100, voided: false },
      { id: "P2", no: "R-2", date: "2026-12-01", fundId: "F2", amount: 300, voided: false }
    ],
    expenses: []
  });
  assert.equal(result.summary.income, 300);
  assert.equal(result.totals.length, 1);
  assert.equal(result.totals[0].fundId, "F2");
});

test("finance page clearly labels this as local review, not bank or central Supabase reconciliation", () => {
  assert.match(html, /ตรวจสอบยอด/);
  assert.match(html, /ข้อมูล Local ที่โหลดอยู่ในอุปกรณ์นี้เท่านั้น/);
  assert.match(html, /ไม่ใช่การกระทบยอดกับรายการเดินบัญชีธนาคารหรือฐานข้อมูล Supabase กลาง/);
  assert.match(html, /ไม่แก้ไข\/บันทึกรายการใด ๆ/);
});
