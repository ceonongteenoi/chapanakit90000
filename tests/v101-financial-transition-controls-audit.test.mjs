import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { evaluateExpenseTransition } from "../supabase/functions/v70-sync/expense-transition.mjs";
import { evaluateExpenseAction } from "../supabase/functions/v70-sync/expense-authorization.mjs";
import { evaluateGenericRefundStatusUpdate, evaluateRefundRequest } from "../supabase/functions/v70-sync/payment-refund-guard.mjs";

const source = await readFile(new URL("../supabase/functions/v70-sync/index.ts", import.meta.url), "utf8");

test("expense helpers describe the intended forward-only transition contract", () => {
  assert.equal(evaluateExpenseTransition("pending", "approved").allowed, true);
  assert.equal(evaluateExpenseTransition("pending", "rejected").allowed, true);
  assert.equal(evaluateExpenseTransition("approved", "paid").allowed, true);
  for (const pair of [
    ["pending", "paid"],
    ["approved", "rejected"],
    ["paid", "pending"],
    ["rejected", "approved"],
    ["voided", "paid"],
  ]) {
    assert.equal(evaluateExpenseTransition(...pair).allowed, false, pair.join(" -> "));
  }
});

test("expense authorization helper requires approval/payment permissions and separation", () => {
  assert.equal(evaluateExpenseAction({
    currentStatus: "pending", requestedStatus: "approved", actorId: "approver",
    createdBy: "creator", hasApprovalPermission: false,
  }).code, "APPROVAL_PERMISSION_REQUIRED");
  assert.equal(evaluateExpenseAction({
    currentStatus: "approved", requestedStatus: "paid", actorId: "approver",
    approvedBy: "approver", hasPaymentPermission: true,
  }).code, "APPROVER_CANNOT_PAY_SAME_EXPENSE");
});

test("audit baseline confirms expense and claim helpers are not yet wired to generic Sync", () => {
  assert.match(source, /import \{ evaluateGenericRefundStatusUpdate \} from "\.\/payment-refund-guard\.mjs"/);
  assert.doesNotMatch(source, /import \{[^}]*evaluateExpenseTransition/s);
  assert.doesNotMatch(source, /import \{[^}]*evaluateExpenseAction/s);
  assert.match(source, /expense: \{ status: \["pending","approved","paid","rejected","voided"\] \}/);
  assert.match(source, /claim: \{ claim_status: \["draft","submitted","under_review","approved","rejected","paid","cancelled"\] \}/);
  assert.match(source, /writePayload\.approved_by = actor\.id/);
  assert.match(source, /writePayload\.paid_by = actor\.id/);
});

test("generic Sync refuses to turn a collection into a refund by status mutation", () => {
  for (const entity of ["payment", "donation"]) {
    assert.equal(evaluateGenericRefundStatusUpdate({
      operation: "update", entity, payload: { payment_status: "refunded" },
    }).code, "REFUND_REQUIRES_DEDICATED_WORKFLOW");
  }
});

test("refund proposal requires a settled original, full amount, same fund, reason and permission", () => {
  const request = {
    sourceType: "payment", originalId: "payment-1", originalStatus: "paid",
    originalAmount: 500, requestedAmount: 500, originalFundId: "fund-a",
    requestedFundId: "fund-a", actorId: "staff-1", reason: "Duplicate collection",
    hasRefundPermission: true,
  };
  assert.equal(evaluateRefundRequest(request).allowed, true);
  assert.equal(evaluateRefundRequest({ ...request, requestedAmount: 250 }).code, "FULL_REFUND_ONLY");
  assert.equal(evaluateRefundRequest({ ...request, requestedFundId: "fund-b" }).code, "REFUND_FUND_MISMATCH");
  assert.equal(evaluateRefundRequest({ ...request, hasRefundPermission: false }).code, "REFUND_PERMISSION_REQUIRED");
});
