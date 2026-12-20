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

  // These relationship tables currently lack row-audit triggers in the inspected
  // Production trigger inventory. Fail closed until an atomic audited command exists.
  if (["member_fund", "beneficiary"].includes(entity)) {
    return {
      allowed: false,
      code: entity === "member_fund"
        ? "MEMBER_FUND_REQUIRES_AUDITED_WORKFLOW"
        : "BENEFICIARY_REQUIRES_AUDITED_WORKFLOW",
      message: entity === "member_fund"
        ? "การเพิ่มหรือแก้ไขความสัมพันธ์สมาชิก-กองทุนถูกระงับชั่วคราวจนกว่าจะมี Workflow ที่บันทึก Audit ในธุรกรรมเดียว"
        : "การเพิ่มหรือแก้ไขผู้รับผลประโยชน์ถูกระงับชั่วคราวจนกว่าจะมี Workflow ที่บันทึก Audit ในธุรกรรมเดียว",
    };
  }

  // Member lifecycle and jurisdiction changes must use a dedicated audited command.
  // Generic CRUD cannot safely prove the actor's authority for status changes or
  // prevent an in-scope editor from moving a member across tambon boundaries.
  if (entity === "member" && operation === "update" &&
      ["member_status", "tambon_id"].some((field) => Object.prototype.hasOwnProperty.call(payload, field))) {
    return {
      allowed: false,
      code: "MEMBER_LIFECYCLE_REQUIRES_DEDICATED_WORKFLOW",
      message: "การเปลี่ยนสถานะสมาชิกหรือย้ายตำบลต้องผ่าน Workflow เฉพาะที่ตรวจสิทธิ์และบันทึก Audit อย่างครบถ้วน",
    };
  }

  if (entity === "member_fund" && operation === "update" &&
      Object.prototype.hasOwnProperty.call(payload, "status")) {
    return {
      allowed: false,
      code: "MEMBER_FUND_STATUS_REQUIRES_DEDICATED_WORKFLOW",
      message: "การเปลี่ยนสถานะสมาชิกในกองทุนต้องผ่าน Workflow เฉพาะที่ตรวจสิทธิ์และบันทึก Audit อย่างครบถ้วน",
    };
  }

  const statusField = {
    payment: "payment_status",
    donation: "payment_status",
    expense: "status",
    claim: "claim_status",
    member_fund: "status",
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
      member_fund: "active",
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
