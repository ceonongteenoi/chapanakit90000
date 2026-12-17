import assert from "node:assert/strict";
import test from "node:test";
import { evaluateExpenseReversal } from "../supabase/functions/v70-sync/expense-reversal.mjs";

const valid = {
  originalExpenseId: "expense-001",
  originalAmount: 1250,
  requestedAmount: 1250,
  actorId: "treasurer-2",
  reason: "Duplicate disbursement recorded",
  hasReversalPermission: true,
};

test("reversal requires an identified original expense and actor", () => {
  assert.equal(evaluateExpenseReversal({ ...valid, originalExpenseId: "" }).code, "ORIGINAL_AND_ACTOR_REQUIRED");
  assert.equal(evaluateExpenseReversal({ ...valid, actorId: "" }).code, "ORIGINAL_AND_ACTOR_REQUIRED");
});

test("reversal amount must be positive and match the original exactly", () => {
  assert.equal(evaluateExpenseReversal({ ...valid, originalAmount: 0 }).code, "INVALID_REVERSAL_AMOUNT");
  assert.equal(evaluateExpenseReversal({ ...valid, requestedAmount: -1 }).code, "INVALID_REVERSAL_AMOUNT");
  assert.equal(evaluateExpenseReversal({ ...valid, requestedAmount: 1249 }).code, "REVERSAL_AMOUNT_MUST_MATCH_ORIGINAL");
});

test("reversal requires a reason and an authorized actor", () => {
  assert.equal(evaluateExpenseReversal({ ...valid, reason: " " }).code, "REVERSAL_REASON_REQUIRED");
  assert.equal(evaluateExpenseReversal({ ...valid, hasReversalPermission: false }).code, "REVERSAL_PERMISSION_REQUIRED");
});

test("valid reversal requires a compensating entry and immutable audit", () => {
  assert.deepEqual(evaluateExpenseReversal(valid), {
    allowed: true,
    code: "REVERSAL_ALLOWED",
    requiresCompensatingEntry: true,
    requiresAuditEvent: true,
    originalExpenseMustRemainImmutable: true,
  });
});

test("admin override requires admin identity and a separate reason", () => {
  const request = { ...valid, hasReversalPermission: false, adminOverride: true };
  assert.equal(evaluateExpenseReversal(request).code, "ADMIN_OVERRIDE_REQUIRES_ADMIN_AND_REASON");
  assert.equal(evaluateExpenseReversal({ ...request, isAdmin: true, overrideReason: "Urgent correction" }).code, "ADMIN_OVERRIDE_REVERSAL_ALLOWED");
  assert.equal(evaluateExpenseReversal({ ...request, isAdmin: false, overrideReason: "Urgent correction" }).code, "ADMIN_OVERRIDE_REQUIRES_ADMIN_AND_REASON");
});
