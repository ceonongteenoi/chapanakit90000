import assert from "node:assert/strict";
import test from "node:test";
import {
  evaluateGenericRefundStatusUpdate,
  evaluateRefundRequest,
} from "../supabase/functions/v70-sync/payment-refund-guard.mjs";

const valid = {
  sourceType: "payment",
  originalId: "payment-001",
  originalStatus: "paid",
  originalAmount: 1250,
  requestedAmount: 1250,
  alreadyRefundedAmount: 0,
  originalFundId: "fund-a",
  requestedFundId: "fund-a",
  actorId: "treasurer-2",
  reason: "Duplicate collection",
  hasRefundPermission: true,
};

test("generic CRUD cannot mark payments or donations refunded", () => {
  for (const entity of ["payment", "donation"]) {
    assert.deepEqual(
      evaluateGenericRefundStatusUpdate({ operation: "update", entity, payload: { payment_status: "refunded" } }),
      {
        allowed: false,
        code: "REFUND_REQUIRES_DEDICATED_WORKFLOW",
        message: "การคืนเงินต้องทำผ่านรายการคืนเงินที่เชื่อมกับรายการรับเงินต้นฉบับ",
      },
    );
  }
});

test("generic CRUD retains ordinary status updates and does not block unrelated entities", () => {
  assert.equal(evaluateGenericRefundStatusUpdate({ operation: "update", entity: "payment", payload: { payment_status: "paid" } }).allowed, true);
  assert.equal(evaluateGenericRefundStatusUpdate({ operation: "update", entity: "payment", payload: { payment_status: "voided" } }).allowed, true);
  assert.equal(evaluateGenericRefundStatusUpdate({ operation: "insert", entity: "payment", payload: { payment_status: "refunded" } }).allowed, true);
  assert.equal(evaluateGenericRefundStatusUpdate({ operation: "update", entity: "expense", payload: { status: "paid" } }).allowed, true);
});

test("refund requires a paid original, source identity, actor, and exact full amount", () => {
  assert.equal(evaluateRefundRequest({ ...valid, originalId: "" }).code, "SOURCE_AND_ACTOR_REQUIRED");
  assert.equal(evaluateRefundRequest({ ...valid, actorId: "" }).code, "SOURCE_AND_ACTOR_REQUIRED");
  assert.equal(evaluateRefundRequest({ ...valid, originalStatus: "pending" }).code, "ORIGINAL_NOT_SETTLED");
  assert.equal(evaluateRefundRequest({ ...valid, requestedAmount: 1249 }).code, "FULL_REFUND_ONLY");
  assert.equal(evaluateRefundRequest({ ...valid, requestedAmount: 0 }).code, "INVALID_REFUND_AMOUNT");
});

test("refund rejects duplicate refunds and cross-fund refund attribution", () => {
  assert.equal(evaluateRefundRequest({ ...valid, alreadyRefundedAmount: 1250 }).code, "REFUND_ALREADY_EXISTS");
  assert.equal(evaluateRefundRequest({ ...valid, requestedFundId: "fund-b" }).code, "REFUND_FUND_MISMATCH");
});

test("refund requires a reason and effective refund permission", () => {
  assert.equal(evaluateRefundRequest({ ...valid, reason: " " }).code, "REFUND_REASON_REQUIRED");
  assert.equal(evaluateRefundRequest({ ...valid, hasRefundPermission: false }).code, "REFUND_PERMISSION_REQUIRED");
});

test("valid refund requires linked record, atomic audit, immutable original and contra-income", () => {
  assert.deepEqual(evaluateRefundRequest(valid), {
    allowed: true,
    code: "REFUND_ALLOWED",
    requiresLinkedRefundRecord: true,
    requiresAtomicAuditEvent: true,
    originalCollectionMustRemainImmutable: true,
    accountingTreatment: "contra_income",
    partialRefundsSupported: false,
  });
});

test("admin override requires verified admin identity and a separate reason", () => {
  const request = { ...valid, hasRefundPermission: false, adminOverride: true };
  assert.equal(evaluateRefundRequest(request).code, "ADMIN_OVERRIDE_REQUIRES_ADMIN_AND_REASON");
  assert.equal(evaluateRefundRequest({ ...request, isAdmin: true, overrideReason: "Correction approved" }).code, "ADMIN_OVERRIDE_REFUND_ALLOWED");
  assert.equal(evaluateRefundRequest({ ...request, isAdmin: false, overrideReason: "Correction approved" }).code, "ADMIN_OVERRIDE_REQUIRES_ADMIN_AND_REASON");
});
