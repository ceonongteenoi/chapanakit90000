/**
 * Finance approval amount-band matrix — Preview only.
 * No thresholds, approver counts, or roles are assumed. Empty bands are intentional
 * until the fund's authorized policy is confirmed.
 */
export const FINANCE_APPROVAL_MATRIX_VERSION = "v1-draft";

export const FINANCE_APPROVAL_MATRIX_KEYS = Object.freeze([
  Object.freeze({ fund: "four-tambon", transactionType: "income", label: "ฌาปนกิจ 4 ตำบล · รายรับ" }),
  Object.freeze({ fund: "four-tambon", transactionType: "expense", label: "ฌาปนกิจ 4 ตำบล · รายจ่าย" }),
  Object.freeze({ fund: "lad-bua-khao", transactionType: "income", label: "กองทุนสวัสดิการลาดบัวขาว · รายรับ" }),
  Object.freeze({ fund: "lad-bua-khao", transactionType: "expense", label: "กองทุนสวัสดิการลาดบัวขาว · รายจ่าย" })
]);

export function createFinanceApprovalMatrixDraft() {
  return FINANCE_APPROVAL_MATRIX_KEYS.map(item => Object.freeze({
    ...item,
    currency: "THB",
    status: "needs_confirmation",
    bands: Object.freeze([])
  }));
}

/**
 * Validate a confirmed amount-band configuration.
 * Bands use inclusive minAmount and exclusive maxAmount; null maxAmount means no upper limit.
 * Each band requires an explicit number of distinct final approvers and role IDs.
 */
export function validateFinanceApprovalBands(bands) {
  const errors = [];
  if (!Array.isArray(bands) || bands.length === 0) {
    return Object.freeze({ valid: false, errors: Object.freeze(["ต้องกำหนดช่วงวงเงินอย่างน้อย 1 ช่วง"]) });
  }

  const normalized = bands.map((band, index) => ({ band, index }));
  for (const { band, index } of normalized) {
    if (!Number.isSafeInteger(band.minAmount) || band.minAmount < 0) errors.push(`ช่วงที่ ${index + 1}: minAmount ต้องเป็นจำนวนเต็มตั้งแต่ 0 บาท`);
    if (band.maxAmount !== null && (!Number.isSafeInteger(band.maxAmount) || band.maxAmount <= band.minAmount)) errors.push(`ช่วงที่ ${index + 1}: maxAmount ต้องมากกว่า minAmount หรือเป็น null`);
    if (!Number.isInteger(band.finalApproverCount) || band.finalApproverCount < 1) errors.push(`ช่วงที่ ${index + 1}: ต้องระบุจำนวนผู้อนุมัติขั้นสุดท้ายอย่างน้อย 1 คน`);
    if (!Array.isArray(band.finalApproverRoles) || band.finalApproverRoles.length < 1 || band.finalApproverRoles.some(role => typeof role !== "string" || !role.trim())) {
      errors.push(`ช่วงที่ ${index + 1}: ต้องระบุตำแหน่งผู้อนุมัติ`);
    } else if (new Set(band.finalApproverRoles).size !== band.finalApproverRoles.length) {
      errors.push(`ช่วงที่ ${index + 1}: ห้ามระบุตำแหน่งผู้อนุมัติซ้ำ`);
    }
  }

  if (errors.length === 0) {
    const sorted = [...bands].sort((a, b) => a.minAmount - b.minAmount);
    if (sorted[0].minAmount !== 0) errors.push("ช่วงแรกต้องเริ่มต้นที่ 0 บาทเพื่อไม่ให้มีรายการตกหล่น");
    for (let i = 0; i < sorted.length - 1; i += 1) {
      if (sorted[i].maxAmount === null || sorted[i].maxAmount !== sorted[i + 1].minAmount) {
        errors.push(`ช่วงวงเงินลำดับ ${i + 1} และ ${i + 2} ต้องต่อเนื่องกันโดยไม่ซ้อนทับหรือมีช่องว่าง`);
      }
    }
    if (sorted.at(-1).maxAmount !== null) errors.push("ช่วงสุดท้ายต้องไม่มีเพดานบน (maxAmount: null)");
  }

  return Object.freeze({ valid: errors.length === 0, errors: Object.freeze(errors) });
}

export function getFinanceApprovalMatrixReadiness(matrices = createFinanceApprovalMatrixDraft()) {
  const unresolved = [];
  const errors = [];
  for (const matrix of matrices) {
    const key = `${matrix.fund}:${matrix.transactionType}`;
    if (matrix.status !== "confirmed") unresolved.push(key);
    const result = validateFinanceApprovalBands(matrix.bands);
    if (!result.valid) errors.push(Object.freeze({ key, errors: result.errors }));
  }
  return Object.freeze({
    ready: matrices.length === FINANCE_APPROVAL_MATRIX_KEYS.length && unresolved.length === 0 && errors.length === 0,
    total: FINANCE_APPROVAL_MATRIX_KEYS.length,
    configured: matrices.length - unresolved.length,
    unresolved: Object.freeze(unresolved),
    errors: Object.freeze(errors)
  });
}
