/**
 * Containment guards for the generic v70-sync CRUD endpoint.
 *
 * Application lifecycle writes are disabled here until dedicated transactional
 * commands exist. Financial workflow transitions are also denied until a
 * database-owned command binds authorization, state transition, audit and
 * idempotency in one transaction.
 */
export function evaluateGenericFinancialStatusTransition({ operation, entity, payload = {} }) {
  // The application entity has no normalized fund_id and no dedicated
  // transactional workflow in this branch. Fail closed for insert/update/delete.
  if (entity === "application") {
    return {
      allowed: false,
      code: "APPLICATION_REQUIRES_DEDICATED_WORKFLOW",
      message: "การบันทึกใบสมัครผ่าน Sync ทั่วไปถูกระงับชั่วคราวจนกว่าจะมี Workflow เฉพาะที่ตรวจสอบกองทุนและบันทึกประวัติอย่างปลอดภัย",
    };
  }

  const statusField = {
    payment: "payment_status",
    donation: "payment_status",
    expense: "status",
    claim: "claim_status",
  }[entity];

  if (!statusField) return { allowed: true, code: "NO_FINANCIAL_STATUS_FIELD" };

  const hasStatus = Object.prototype.hasOwnProperty.call(payload, statusField);
  if (!hasStatus) return { allowed: true, code: "NO_STATUS_TRANSITION_REQUESTED" };

  if (operation === "insert") {
    const initialStatus = {
      payment: "pending",
      donation: "pending",
      expense: "pending",
      claim: "submitted",
    }[entity];

    if (payload[statusField] === initialStatus) {
      return { allowed: true, code: "INITIAL_STATUS_ONLY" };
    }

    return {
      allowed: false,
      code: "FINANCIAL_INSERT_REQUIRES_INITIAL_STATUS",
      message: "การสร้างรายการการเงินผ่านช่องทางทั่วไปอนุญาตเฉพาะสถานะเริ่มต้น รายการที่อนุมัติหรือจ่ายแล้วต้องผ่านคำสั่งเฉพาะแบบ Atomic",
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
