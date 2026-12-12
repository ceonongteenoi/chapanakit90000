/**
 * Finance authority assignment and delegation contract — Preview only.
 * Uses opaque principal IDs; never stores names, credentials, or personal data.
 * This module does not grant permissions or connect to Auth/Production.
 */
export const FINANCE_AUTHORITY_STAGES = Object.freeze(["review", "final_approve"]);
export const FINANCE_AUTHORITY_ROLES = Object.freeze(["treasurer", "executive", "admin"]);

const FUND_TYPES = new Set(["four-tambon", "lad-bua-khao"]);
const TX_TYPES = new Set(["income", "expense"]);
const isIsoDate = value => typeof value === "string" && !Number.isNaN(Date.parse(value)) && /^\d{4}-\d{2}-\d{2}T/.test(value);

export function validateFinanceAuthorityAssignments(assignments) {
  const errors = [];
  if (!Array.isArray(assignments)) return Object.freeze({ valid: false, errors: Object.freeze(["รายการผู้มีอำนาจต้องเป็น Array"]) });
  const ids = new Set();
  for (const [index, item] of assignments.entries()) {
    const prefix = `รายการที่ ${index + 1}`;
    if (!item || typeof item !== "object") { errors.push(`${prefix}: รูปแบบไม่ถูกต้อง`); continue; }
    if (typeof item.id !== "string" || !item.id.trim() || ids.has(item.id)) errors.push(`${prefix}: ต้องมีรหัสรายการที่ไม่ซ้ำ`);
    else ids.add(item.id);
    if (typeof item.principalId !== "string" || !item.principalId.trim()) errors.push(`${prefix}: ต้องระบุรหัสบัญชีผู้มีอำนาจ`);
    if (!FINANCE_AUTHORITY_ROLES.includes(item.role)) errors.push(`${prefix}: ตำแหน่งไม่มีสิทธิ์ในข้อเสนอ`);
    if (!FUND_TYPES.has(item.fund)) errors.push(`${prefix}: กองทุนไม่ถูกต้อง`);
    if (!TX_TYPES.has(item.transactionType)) errors.push(`${prefix}: ประเภทรายการไม่ถูกต้อง`);
    if (!Array.isArray(item.stages) || item.stages.length < 1 || item.stages.some(stage => !FINANCE_AUTHORITY_STAGES.includes(stage)) || new Set(item.stages).size !== item.stages.length) {
      errors.push(`${prefix}: ขั้นตอนอนุมัติไม่ถูกต้อง`);
    }
    if (!isIsoDate(item.activeFrom) || !isIsoDate(item.activeUntil) || Date.parse(item.activeUntil) <= Date.parse(item.activeFrom)) {
      errors.push(`${prefix}: ต้องระบุช่วงเวลามีผลที่ถูกต้อง`);
    }
    const hasDelegate = item.delegatePrincipalId !== null && item.delegatePrincipalId !== undefined && item.delegatePrincipalId !== "";
    if (hasDelegate) {
      if (typeof item.delegatePrincipalId !== "string" || !item.delegatePrincipalId.trim()) errors.push(`${prefix}: รหัสผู้รับมอบอำนาจไม่ถูกต้อง`);
      if (item.delegatePrincipalId === item.principalId) errors.push(`${prefix}: ห้ามมอบอำนาจให้บัญชีเดียวกัน`);
      if (!isIsoDate(item.delegationFrom) || !isIsoDate(item.delegationUntil) || Date.parse(item.delegationUntil) <= Date.parse(item.delegationFrom)) {
        errors.push(`${prefix}: ต้องระบุช่วงเวลามอบอำนาจให้ถูกต้อง`);
      } else if (isIsoDate(item.activeFrom) && isIsoDate(item.activeUntil) &&
        (Date.parse(item.delegationFrom) < Date.parse(item.activeFrom) || Date.parse(item.delegationUntil) > Date.parse(item.activeUntil))) {
        errors.push(`${prefix}: ช่วงมอบอำนาจต้องอยู่ภายในช่วงเวลาที่ได้รับมอบหมาย`);
      }
      if (item.delegateRole !== undefined && !FINANCE_AUTHORITY_ROLES.includes(item.delegateRole)) errors.push(`${prefix}: ตำแหน่งผู้รับมอบอำนาจไม่ถูกต้อง`);
    }
  }
  return Object.freeze({ valid: errors.length === 0, errors: Object.freeze(errors) });
}

/** Resolve an assigned authority for a specific fund, transaction type, stage and instant. */
export function resolveFinanceAuthority(assignments, request) {
  const { principalId, fund, transactionType, stage, at } = request || {};
  if (typeof principalId !== "string" || !principalId || !FUND_TYPES.has(fund) || !TX_TYPES.has(transactionType) ||
      !FINANCE_AUTHORITY_STAGES.includes(stage) || !isIsoDate(at)) {
    return Object.freeze({ authorized: false, reason: "invalid_request" });
  }
  const validation = validateFinanceAuthorityAssignments(assignments);
  if (!validation.valid) return Object.freeze({ authorized: false, reason: "invalid_assignments", errors: validation.errors });
  const instant = Date.parse(at);
  const match = assignments.find(item => {
    if (item.fund !== fund || item.transactionType !== transactionType || !item.stages.includes(stage)) return false;
    if (instant < Date.parse(item.activeFrom) || instant >= Date.parse(item.activeUntil)) return false;
    if (item.principalId === principalId) return true;
    return item.delegatePrincipalId === principalId && isIsoDate(item.delegationFrom) && isIsoDate(item.delegationUntil) &&
      instant >= Date.parse(item.delegationFrom) && instant < Date.parse(item.delegationUntil);
  });
  if (!match) return Object.freeze({ authorized: false, reason: "no_active_assignment" });
  return Object.freeze({
    authorized: true,
    assignmentId: match.id,
    delegated: match.principalId !== principalId,
    authorityRole: match.principalId === principalId ? match.role : (match.delegateRole || match.role)
  });
}

/** Creator, reviewer and final approver must be distinct authenticated principals. */
export function checkFinanceSeparationOfDuties({ creatorId, reviewerId, finalApproverIds = [] } = {}) {
  const errors = [];
  if (typeof creatorId !== "string" || !creatorId.trim()) errors.push("ไม่พบผู้สร้างรายการ");
  if (typeof reviewerId !== "string" || !reviewerId.trim()) errors.push("ไม่พบผู้ตรวจสอบ");
  if (!Array.isArray(finalApproverIds) || finalApproverIds.length === 0) errors.push("ต้องมีผู้อนุมัติขั้นสุดท้ายอย่างน้อย 1 คน");
  if (new Set(finalApproverIds).size !== finalApproverIds.length) errors.push("ผู้อนุมัติขั้นสุดท้ายต้องไม่ซ้ำบัญชีกัน");
  if (reviewerId && reviewerId === creatorId) errors.push("ผู้สร้างรายการห้ามตรวจสอบรายการของตนเอง");
  if (Array.isArray(finalApproverIds)) {
    if (finalApproverIds.includes(creatorId)) errors.push("ผู้สร้างรายการห้ามอนุมัติรายการของตนเอง");
    if (finalApproverIds.includes(reviewerId)) errors.push("ผู้ตรวจสอบห้ามเป็นผู้อนุมัติขั้นสุดท้ายในรายการเดียวกัน");
  }
  return Object.freeze({ valid: errors.length === 0, errors: Object.freeze(errors) });
}
