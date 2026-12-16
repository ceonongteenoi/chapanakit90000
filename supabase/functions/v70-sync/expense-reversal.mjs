/**
 * Proposed paid-expense reversal guard.
 *
 * Pure design/test helper only. It does not write a reversal, mutate the
 * original expense, or authorize a Production request. The eventual database
 * transaction must create a linked compensating record and audit event
 * atomically; callers must not mark a paid expense voided directly.
 */
export function evaluateExpenseReversal({
  originalExpenseId,
  originalAmount,
  requestedAmount,
  actorId,
  reason = "",
  hasReversalPermission = false,
  isAdmin = false,
  adminOverride = false,
  overrideReason = "",
}) {
  if (!originalExpenseId || !actorId) {
    return { allowed: false, code: "ORIGINAL_AND_ACTOR_REQUIRED" };
  }
  if (!Number.isFinite(originalAmount) || originalAmount <= 0 ||
      !Number.isFinite(requestedAmount) || requestedAmount <= 0) {
    return { allowed: false, code: "INVALID_REVERSAL_AMOUNT" };
  }
  if (requestedAmount !== originalAmount) {
    return { allowed: false, code: "REVERSAL_AMOUNT_MUST_MATCH_ORIGINAL" };
  }
  if (!String(reason).trim()) {
    return { allowed: false, code: "REVERSAL_REASON_REQUIRED" };
  }
  const override = adminOverride === true;
  if (override && (!isAdmin || !String(overrideReason).trim())) {
    return { allowed: false, code: "ADMIN_OVERRIDE_REQUIRES_ADMIN_AND_REASON" };
  }
  if (!hasReversalPermission && !override) {
    return { allowed: false, code: "REVERSAL_PERMISSION_REQUIRED" };
  }
  return {
    allowed: true,
    code: override ? "ADMIN_OVERRIDE_REVERSAL_ALLOWED" : "REVERSAL_ALLOWED",
    requiresCompensatingEntry: true,
    requiresAuditEvent: true,
    originalExpenseMustRemainImmutable: true,
  };
}
