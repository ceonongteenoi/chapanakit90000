/**
 * Proposed expense authorization policy.
 *
 * Pure policy helper for tests and design validation only. It is NOT wired
 * into the deployed v70-sync Edge Function and is not an authorization
 * boundary by itself. Permission booleans must eventually be resolved from
 * the active database profile/permission_overrides inside the trusted
 * transaction, with fund/tambon scope enforced by RLS/database checks.
 */
import { evaluateExpenseTransition } from "./expense-transition.mjs";

export function evaluateExpenseAction({
  currentStatus,
  requestedStatus,
  actorId,
  createdBy = null,
  approvedBy = null,
  hasApprovalPermission = false,
  hasPaymentPermission = false,
  isAdmin = false,
  adminOverride = false,
  overrideReason = "",
  requireSeparationOfDuties = true,
}) {
  const transition = evaluateExpenseTransition(currentStatus, requestedStatus);
  if (!transition.allowed) {
    return { allowed: false, code: transition.code, requiresAuditEvent: false };
  }
  if (!actorId) {
    return { allowed: false, code: "ACTOR_REQUIRED", requiresAuditEvent: false };
  }

  const override = adminOverride === true;
  if (override && (!isAdmin || !String(overrideReason).trim())) {
    return { allowed: false, code: "ADMIN_OVERRIDE_REQUIRES_ADMIN_AND_REASON", requiresAuditEvent: false };
  }

  if (currentStatus === "pending" && ["approved", "rejected"].includes(requestedStatus)) {
    if (createdBy && actorId === createdBy) {
      return { allowed: false, code: "CANNOT_DECIDE_OWN_EXPENSE", requiresAuditEvent: false };
    }
    if (!hasApprovalPermission && !override) {
      return { allowed: false, code: "APPROVAL_PERMISSION_REQUIRED", requiresAuditEvent: false };
    }
    return { allowed: true, code: override ? "ADMIN_OVERRIDE_ALLOWED" : "APPROVAL_ALLOWED", requiresAuditEvent: override };
  }

  if (currentStatus === "approved" && requestedStatus === "paid") {
    if (!approvedBy) {
      return { allowed: false, code: "APPROVER_ATTRIBUTION_REQUIRED", requiresAuditEvent: false };
    }
    if (requireSeparationOfDuties && actorId === approvedBy) {
      return { allowed: false, code: "APPROVER_CANNOT_PAY_SAME_EXPENSE", requiresAuditEvent: false };
    }
    if (!hasPaymentPermission && !override) {
      return { allowed: false, code: "PAYMENT_PERMISSION_REQUIRED", requiresAuditEvent: false };
    }
    return { allowed: true, code: override ? "ADMIN_OVERRIDE_ALLOWED" : "PAYMENT_ALLOWED", requiresAuditEvent: override };
  }

  return { allowed: false, code: "UNSUPPORTED_EXPENSE_ACTION", requiresAuditEvent: false };
}
