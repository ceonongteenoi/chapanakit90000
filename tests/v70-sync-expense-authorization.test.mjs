import assert from "node:assert/strict";
import test from "node:test";
import { evaluateExpenseAction } from "../supabase/functions/v70-sync/expense-authorization.mjs";

const baseApproval = {
  currentStatus: "pending",
  requestedStatus: "approved",
  actorId: "approver-2",
  createdBy: "creator-1",
  hasApprovalPermission: true,
};

test("approval requires permission and cannot be performed by the expense creator", () => {
  assert.equal(evaluateExpenseAction(baseApproval).allowed, true);
  assert.equal(evaluateExpenseAction({ ...baseApproval, hasApprovalPermission: false }).code, "APPROVAL_PERMISSION_REQUIRED");
  assert.equal(evaluateExpenseAction({ ...baseApproval, actorId: "creator-1" }).code, "CANNOT_DECIDE_OWN_EXPENSE");
});

test("payment requires an approved attribution, payment permission, and a different actor", () => {
  const payment = {
    currentStatus: "approved",
    requestedStatus: "paid",
    actorId: "payer-3",
    approvedBy: "approver-2",
    hasPaymentPermission: true,
  };
  assert.equal(evaluateExpenseAction(payment).allowed, true);
  assert.equal(evaluateExpenseAction({ ...payment, approvedBy: null }).code, "APPROVER_ATTRIBUTION_REQUIRED");
  assert.equal(evaluateExpenseAction({ ...payment, actorId: "approver-2" }).code, "APPROVER_CANNOT_PAY_SAME_EXPENSE");
  assert.equal(evaluateExpenseAction({ ...payment, hasPaymentPermission: false }).code, "PAYMENT_PERMISSION_REQUIRED");
});

test("admin override requires admin identity and a reason, and is auditable", () => {
  const missingPermission = { ...baseApproval, hasApprovalPermission: false, isAdmin: true, adminOverride: true };
  assert.equal(evaluateExpenseAction(missingPermission).code, "ADMIN_OVERRIDE_REQUIRES_ADMIN_AND_REASON");
  const validOverride = { ...missingPermission, overrideReason: "Emergency correction" };
  assert.deepEqual(evaluateExpenseAction(validOverride), {
    allowed: true,
    code: "ADMIN_OVERRIDE_ALLOWED",
    requiresAuditEvent: true,
  });
  assert.equal(
    evaluateExpenseAction({ ...validOverride, isAdmin: false }).code,
    "ADMIN_OVERRIDE_REQUIRES_ADMIN_AND_REASON",
  );
  assert.equal(
    evaluateExpenseAction({ ...validOverride, actorId: "creator-1" }).code,
    "CANNOT_DECIDE_OWN_EXPENSE",
  );
});

test("admin override cannot bypass separation of duties for expense payment", () => {
  const overridePayment = {
    currentStatus: "approved",
    requestedStatus: "paid",
    actorId: "approver-2",
    approvedBy: "approver-2",
    hasPaymentPermission: false,
    isAdmin: true,
    adminOverride: true,
    overrideReason: "Urgent payment correction",
  };
  assert.equal(
    evaluateExpenseAction(overridePayment).code,
    "APPROVER_CANNOT_PAY_SAME_EXPENSE",
  );
  assert.deepEqual(
    evaluateExpenseAction({ ...overridePayment, requireSeparationOfDuties: false }),
    { allowed: true, code: "ADMIN_OVERRIDE_ALLOWED", requiresAuditEvent: true },
  );
});

test("invalid transitions and missing actor are denied", () => {
  assert.equal(evaluateExpenseAction({ ...baseApproval, requestedStatus: "paid" }).allowed, false);
  assert.equal(evaluateExpenseAction({ ...baseApproval, actorId: "" }).code, "ACTOR_REQUIRED");
});
