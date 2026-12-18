/**
 * Containment guard for the generic v70-sync CRUD endpoint.
 *
 * This endpoint is not an atomic financial command. Until a dedicated
 * database-owned command binds authorization, approval, state transition,
 * audit and idempotency in one transaction, it must not confirm collections
 * or advance financial workflow statuses.
 */
export function evaluateGenericFinancialStatusTransition({ operation, entity, payload = {} }) {
  const statusField = {
    payment: "payment_status",
    donation: "payment_status",
    expense: "status",
    claim: "claim_status",
  }[entity];

  if (!statusField) return { allowed: true, code: "NO_FINANCIAL_STATUS_FIELD" };

  const hasStatus = Object.prototype.hasOwnProperty.call(payload, statusField);
  if (!hasStatus) return { allowed: true, code: "NO_STATUS_TRANSITION_REQUESTED" };

  if (operation === "insert" && (entity === "payment" || entity === "donation")) {
    if (payload[statusField] === "pending") {
      return { allowed: true, code: "PENDING_COLLECTION_ONLY" };
    }
    return {
      allowed: false,
      code: "COLLECTION_CONFIRMATION_REQUIRES_ATOMIC_COMMAND",
      message: "การยืนยันว่าได้รับเงินจริงต้องผ่านคำสั่งรับเงินที่ตรวจสอบสิทธิ์และบันทึกประวัติแบบ Atomic",
    };
  }

  if (operation === "update") {
    return {
      allowed: false,
      code: "FINANCIAL_TRANSITION_REQUIRES_ATOMIC_COMMAND",
      message: "การเปลี่ยนสถานะรายการการเงินต้องผ่านคำสั่งเฉพาะที่เชื่อมการอนุมัติ การบันทึก และประวัติในธุรกรรมเดียว",
    };
  }

  return { allowed: true, code: "NO_PROTECTED_TRANSITION" };
}
