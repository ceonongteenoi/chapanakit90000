import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { evaluateGenericFinancialStatusTransition as guard } from "./financial-status-transition-guard.mjs";

test("payment and donation inserts may remain pending but cannot assert money was received", () => {
  for (const entity of ["payment", "donation"]) {
    assert.equal(guard({ operation: "insert", entity, payload: { payment_status: "pending" } }).allowed, true);
    const paid = guard({ operation: "insert", entity, payload: { payment_status: "paid" } });
    assert.equal(paid.allowed, false);
    assert.equal(paid.code, "COLLECTION_CONFIRMATION_REQUIRES_ATOMIC_COMMAND");
    assert.equal(guard({ operation: "insert", entity, payload: {} }).allowed, true);
  }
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

test("unrelated entities are not affected", () => {
  assert.equal(guard({ operation: "update", entity: "member", payload: { member_status: "active" } }).allowed, true);
  assert.equal(guard({ operation: "update", entity: "application", payload: { status: "approved" } }).allowed, true);
});

test("the Sync handler invokes the guard before reserving an operation ledger row", async () => {
  const source = await readFile(new URL("./index.ts", import.meta.url), "utf8");
  assert.match(source, /evaluateGenericFinancialStatusTransition/);
  assert.ok(source.indexOf("const financialStatusGuard = evaluateGenericFinancialStatusTransition") < source.indexOf('from("v70_sync_operations").insert'));
  const guardSource = await readFile(new URL("./financial-status-transition-guard.mjs", import.meta.url), "utf8");
  assert.match(guardSource, /COLLECTION_CONFIRMATION_REQUIRES_ATOMIC_COMMAND/);
});
