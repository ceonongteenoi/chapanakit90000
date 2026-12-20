import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { evaluateGenericFinancialStatusTransition as guard } from "./financial-status-transition-guard.mjs";

test("financial inserts allow only their initial state or an omitted status", () => {
  const initial = [
    ["payment", "payment_status", "pending"],
    ["donation", "payment_status", "pending"],
    ["expense", "status", "pending"],
    ["claim", "claim_status", "submitted"],
  ];
  for (const [entity, field, value] of initial) {
    assert.equal(guard({ operation: "insert", entity, payload: { [field]: value } }).allowed, true, entity);
    assert.equal(guard({ operation: "insert", entity, payload: {} }).allowed, true, entity + ": omitted");
  }
});

test("financial inserts cannot start in an approved, paid, voided, rejected or otherwise advanced state", () => {
  const cases = [
    ["payment", "payment_status", ["paid", "voided", "refunded", "approved"]],
    ["donation", "payment_status", ["paid", "voided", "refunded", "approved"]],
    ["expense", "status", ["approved", "paid", "rejected", "voided"]],
    ["claim", "claim_status", ["draft", "under_review", "approved", "rejected", "paid", "cancelled"]],
  ];
  for (const [entity, field, values] of cases) {
    for (const value of values) {
      const result = guard({ operation: "insert", entity, payload: { [field]: value } });
      assert.equal(result.allowed, false, entity + ":" + value);
      assert.equal(result.code, "FINANCIAL_INSERT_REQUIRES_INITIAL_STATUS");
    }
  }
});

test("the Sync insert allowlists exclude caller-supplied expense and claim workflow statuses", async () => {
  const source = await readFile(new URL("./index.ts", import.meta.url), "utf8");
  assert.match(source, /expense:\s*\{[\s\S]*?insert:\s*\[[^\]]*\]/);
  const expense = source.match(/expense:\s*\{[\s\S]*?insert:\s*\[([^\]]*)\]/)?.[1] || "";
  const claim = source.match(/claim:\s*\{[\s\S]*?insert:\s*\[([^\]]*)\]/)?.[1] || "";
  assert.doesNotMatch(expense, /"status"/);
  assert.doesNotMatch(claim, /"claim_status"/);
  assert.match(source, /if \(!writePayload\.status\) writePayload\.status = "pending"/);
  assert.match(source, /writePayload\.claim_status = writePayload\.claim_status \|\| "submitted"/);
});

test("generic payment and donation updates cannot confirm, void, or refund collections", () => {
  for (const entity of ["payment", "donation"]) {
    for (const payment_status of ["pending", "paid", "voided", "refunded"]) {
      const result = guard({ operation: "update", entity, payload: { payment_status } });
      assert.equal(result.allowed, false, entity + ":" + payment_status);
      assert.equal(result.code, "FINANCIAL_TRANSITION_REQUIRES_ATOMIC_COMMAND");
    }
  }
});

test("generic expense and claim updates cannot approve, reject, or disburse", () => {
  for (const status of ["pending", "approved", "paid", "rejected", "voided"]) {
    assert.equal(guard({ operation: "update", entity: "expense", payload: { status } }).allowed, false);
  }
  for (const claim_status of ["draft", "submitted", "under_review", "approved", "rejected", "paid", "cancelled"]) {
    assert.equal(guard({ operation: "update", entity: "claim", payload: { claim_status } }).allowed, false);
  }
});

test("non-status metadata updates remain available through the existing generic path", () => {
  for (const [entity, payload] of [
    ["payment", { notes: "ตรวจสอบเอกสาร" }],
    ["donation", { collector_name: "เจ้าหน้าที่" }],
    ["expense", { notes: "เอกสารแนบครบ" }],
    ["claim", { notes: "รอตรวจสอบเอกสาร" }],
  ]) assert.equal(guard({ operation: "update", entity, payload }).allowed, true);
});

test("application writes are denied through generic Sync until dedicated workflow exists", () => {
  for (const operation of ["insert", "update", "delete"]) {
    const result = guard({ operation, entity: "application", payload: operation === "delete" ? {} : { status: "approved" } });
    assert.equal(result.allowed, false, operation);
    assert.equal(result.code, "APPLICATION_REQUIRES_DEDICATED_WORKFLOW");
  }
});

test("generic member lifecycle and tambon changes require a dedicated audited workflow", () => {
  for (const payload of [
    { member_status: "active" },
    { member_status: "suspended" },
    { tambon_id: "00000000-0000-4000-8000-000000000001" },
    { member_status: "active", tambon_id: "00000000-0000-4000-8000-000000000001" },
  ]) {
    const result = guard({ operation: "update", entity: "member", payload });
    assert.equal(result.allowed, false);
    assert.equal(result.code, "MEMBER_LIFECYCLE_REQUIRES_DEDICATED_WORKFLOW");
  }
  assert.equal(guard({ operation: "update", entity: "member", payload: { phone: "0812345678" } }).allowed, true);
});

test("member-fund inserts may only begin in the active state", () => {
  assert.equal(guard({ operation: "insert", entity: "member_fund", payload: {} }).allowed, true);
  assert.equal(guard({ operation: "insert", entity: "member_fund", payload: { status: "active" } }).allowed, true);
  for (const status of ["inactive", "ended"]) {
    const result = guard({ operation: "insert", entity: "member_fund", payload: { status } });
    assert.equal(result.allowed, false);
    assert.equal(result.code, "FINANCIAL_INSERT_REQUIRES_INITIAL_STATUS");
  }
});

test("generic member-fund status changes require a dedicated audited workflow", () => {
  const result = guard({ operation: "update", entity: "member_fund", payload: { status: "inactive" } });
  assert.equal(result.allowed, false);
  assert.equal(result.code, "MEMBER_FUND_STATUS_REQUIRES_DEDICATED_WORKFLOW");
  assert.equal(guard({ operation: "update", entity: "member_fund", payload: { joined_at: "2026-12-20" } }).allowed, true);
});

test("the Sync handler invokes the guard before reserving an operation ledger row", async () => {
  const source = await readFile(new URL("./index.ts", import.meta.url), "utf8");
  assert.match(source, /evaluateGenericFinancialStatusTransition/);
  assert.ok(source.indexOf("const financialStatusGuard = evaluateGenericFinancialStatusTransition") < source.indexOf('from("v70_sync_operations").insert'));
  const guardSource = await readFile(new URL("./financial-status-transition-guard.mjs", import.meta.url), "utf8");
  assert.match(guardSource, /FINANCIAL_INSERT_REQUIRES_INITIAL_STATUS/);
});
