/**
 * Refund policy guards for the v70-sync source.
 *
 * The generic CRUD endpoint must never mark a collection as refunded: a
 * refund needs a dedicated atomic operation that verifies and links the
 * original settled collection. This module is pure policy only; it does not
 * read rows, resolve permissions, or write to Production.
 */
export function evaluateGenericRefundStatusUpdate({ operation, entity, payload = {} }) {
  const refundRequested =
    operation === "update" &&
    (entity === "payment" || entity === "donation") &&
    payload.payment_status === "refunded";

  if (refundRequested) {
    return {
      allowed: false,
      code: "REFUND_REQUIRES_DEDICATED_WORKFLOW",
      message: "การคืนเงินต้องทำผ่านรายการคืนเงินที่เชื่อมกับรายการรับเงินต้นฉบับ",
    };
  }

  return { allowed: true, code: "GENERIC_STATUS_UPDATE_ALLOWED" };
}

/**
 * Initial proposal: full refunds only. The original paid row remains
 * immutable; the future transaction writes a linked refund record and audit
 * event atomically. Partial refunds require a separately approved policy.
 */
export function evaluateRefundRequest({
  sourceType,
  originalId,
  originalStatus,
  originalAmount,
  requestedAmount,
  alreadyRefundedAmount = 0,
  originalFundId,
  requestedFundId,
  actorId,
  reason = "",
  hasRefundPermission = false,
  isAdmin = false,
  adminOverride = false,
  overrideReason = "",
}) {
  if (!["payment", "donation"].includes(sourceType) || !originalId || !actorId) {
    return { allowed: false, code: "SOURCE_AND_ACTOR_REQUIRED" };
  }
  if (originalStatus !== "paid") {
    return { allowed: false, code: "ORIGINAL_NOT_SETTLED" };
  }
  if (!Number.isFinite(originalAmount) || originalAmount <= 0 ||
      !Number.isFinite(requestedAmount) || requestedAmount <= 0 ||
      !Number.isFinite(alreadyRefundedAmount) || alreadyRefundedAmount < 0) {
    return { allowed: false, code: "INVALID_REFUND_AMOUNT" };
  }
  if (requestedAmount !== originalAmount) {
    return { allowed: false, code: "FULL_REFUND_ONLY" };
  }
  if (alreadyRefundedAmount > 0) {
    return { allowed: false, code: "REFUND_ALREADY_EXISTS" };
  }
  if (!originalFundId || !requestedFundId || originalFundId !== requestedFundId) {
    return { allowed: false, code: "REFUND_FUND_MISMATCH" };
  }
  if (!String(reason).trim()) {
    return { allowed: false, code: "REFUND_REASON_REQUIRED" };
  }
  const override = adminOverride === true;
  if (override && (!isAdmin || !String(overrideReason).trim())) {
    return { allowed: false, code: "ADMIN_OVERRIDE_REQUIRES_ADMIN_AND_REASON" };
  }
  if (!hasRefundPermission && !override) {
    return { allowed: false, code: "REFUND_PERMISSION_REQUIRED" };
  }

  return {
    allowed: true,
    code: override ? "ADMIN_OVERRIDE_REFUND_ALLOWED" : "REFUND_ALLOWED",
    requiresLinkedRefundRecord: true,
    requiresAtomicAuditEvent: true,
    originalCollectionMustRemainImmutable: true,
    accountingTreatment: "contra_income",
    partialRefundsSupported: false,
  };
}
