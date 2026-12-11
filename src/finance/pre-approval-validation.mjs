/**
 * Finance pre-approval validation — Preview-only contract.
 * Validates a draft against explicitly supplied policy/authority fixtures.
 * It does not authorize, persist, post, receipt, or pay real transactions.
 */
import {
  resolveFinanceAuthority,
  checkFinanceSeparationOfDuties
} from "./authority-assignment.mjs";
import { validateFinanceApprovalBands } from "./approval-matrix.mjs";

const FUNDS = new Set(["four-tambon", "lad-bua-khao"]);
const TYPES = new Set(["income", "expense"]);
const isRecord = value => value !== null && typeof value === "object" && !Array.isArray(value);
const isIsoDate = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}(?:T.*Z)?$/.test(value) && !Number.isNaN(Date.parse(value));
const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

function addError(errors, code, message) {
  errors.push(Object.freeze({ code, message }));
}

/** Stable JSON representation for tamper-evident comparison inside this Preview flow only. */
export function canonicalFinanceDraft(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalFinanceDraft).join(",")}]`;
  if (isRecord(value)) {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonicalFinanceDraft(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** Create an immutable snapshot; this is not a cryptographic signature or server record. */
export function freezeFinanceDraftSnapshot(draft, revision = 1) {
  if (!isRecord(draft) || !Number.isSafeInteger(revision) || revision < 1) {
    throw new TypeError("ต้องระบุร่างรายการและเลข revision ที่ถูกต้อง");
  }
  const snapshot = JSON.parse(JSON.stringify(draft));
  const freezeDeep = value => {
    if (isRecord(value) || Array.isArray(value)) {
      Object.values(value).forEach(freezeDeep);
      Object.freeze(value);
    }
    return value;
  };
  freezeDeep(snapshot);
  return Object.freeze({
    revision,
    snapshot,
    canonical: canonicalFinanceDraft(snapshot)
  });
}

/** Detects mutation or revision mismatch against a locally frozen Preview snapshot. */
export function verifyFinanceDraftSnapshot(draft, frozenSnapshot, currentRevision) {
  const errors = [];
  if (!frozenSnapshot || !isRecord(frozenSnapshot.snapshot)) {
    errors.push("ไม่พบ snapshot ที่ตรึงไว้");
  } else {
    if (currentRevision !== frozenSnapshot.revision) errors.push("revision เปลี่ยนหลังจากตรึง snapshot");
    if (canonicalFinanceDraft(draft) !== frozenSnapshot.canonical) errors.push("ข้อมูลรายการเปลี่ยนหลังจากตรึง snapshot");
    if (canonicalFinanceDraft(frozenSnapshot.snapshot) !== frozenSnapshot.canonical) errors.push("snapshot ต้นฉบับไม่ตรงกับค่าอ้างอิง");
  }
  return Object.freeze({ valid: errors.length === 0, errors: Object.freeze(errors) });
}

function findAmountBand(matrix, amount) {
  if (!matrix || matrix.status !== "confirmed" || !Array.isArray(matrix.bands)) return null;
  return matrix.bands.find(band =>
    Number.isSafeInteger(band.minAmount) &&
    amount >= band.minAmount &&
    (band.maxAmount === null || amount < band.maxAmount)
  ) || null;
}

/**
 * Validate before submission.
 * requirements controls fund-specific payee/member/evidence requirements; no
 * unconfirmed business requirement is silently imposed by this module.
 */
export function validateFinancePreApproval(input = {}) {
  const errors = [];
  const warnings = [];
  const { draft, context = {} } = input;
  if (!isRecord(draft)) {
    addError(errors, "draft.invalid", "ข้อมูลร่างรายการต้องเป็น object");
    return Object.freeze({ valid: false, ready: false, errors: Object.freeze(errors), warnings: Object.freeze(warnings), checks: Object.freeze({}) });
  }

  if (!FUNDS.has(draft.fund)) addError(errors, "fund.invalid", "ต้องเลือกกองทุนที่รองรับ");
  if (!TYPES.has(draft.transactionType)) addError(errors, "transaction_type.invalid", "ประเภทรายการต้องเป็นรายรับหรือรายจ่าย");
  if (!Number.isSafeInteger(draft.amount) || draft.amount <= 0) addError(errors, "amount.invalid", "จำนวนเงินต้องเป็นจำนวนเต็มบาทที่มากกว่า 0");
  if (!isIsoDate(draft.transactionDate)) addError(errors, "date.invalid", "วันที่ทำรายการไม่ถูกต้อง");
  if (typeof draft.reference !== "string" || !draft.reference.trim()) addError(errors, "reference.missing", "ต้องระบุเลขที่อ้างอิงรายการ");
  if (draft.reference && draft.reference.length > 80) addError(errors, "reference.too_long", "เลขที่อ้างอิงต้องไม่เกิน 80 ตัวอักษร");

  const requirements = context.requirements || {};
  if (requirements.payeeRequired === true && !(typeof draft.payee === "string" && draft.payee.trim())) {
    addError(errors, "payee.required", "กติกาที่กำหนดต้องระบุผู้รับเงิน/ผู้ชำระเงิน");
  }
  if (requirements.memberRequired === true && !(typeof draft.memberId === "string" && draft.memberId.trim())) {
    addError(errors, "member.required", "กติกาที่กำหนดต้องระบุสมาชิกที่เกี่ยวข้อง");
  }
  if (requirements.evidenceRequired === true) {
    const evidence = Array.isArray(draft.evidence) ? draft.evidence : [];
    const acceptable = evidence.some(item => isRecord(item) &&
      typeof item.kind === "string" && item.kind.trim() &&
      typeof item.reference === "string" && item.reference.trim());
    if (!acceptable) addError(errors, "evidence.required", "ต้องมีข้อมูลอ้างอิงหลักฐานอย่างน้อย 1 รายการ");
  }
  if (Array.isArray(draft.evidence) && draft.evidence.some(item =>
    !isRecord(item) || Object.keys(item).some(key => !["kind", "reference"].includes(key)) ||
    typeof item.kind !== "string" || !item.kind.trim() || item.kind.length > 40 ||
    typeof item.reference !== "string" || !item.reference.trim() || item.reference.length > 160 ||
    ["data:", "blob:", "http://", "https://"].some(prefix => item.reference.toLowerCase().startsWith(prefix))
  )) addError(errors, "evidence.invalid", "ข้อมูลอ้างอิงหลักฐานต้องเป็นชนิดและรหัสอ้างอิงเท่านั้น ห้ามใส่ไฟล์หรือ URL");


  let amountBand = null;
  const matrices = Array.isArray(context.matrices) ? context.matrices : [];
  const matrix = matrices.find(item =>
    item.fund === draft.fund && item.transactionType === draft.transactionType
  );
  if (matrix?.status === "confirmed") {
    const matrixValidation = validateFinanceApprovalBands(matrix.bands);
    if (!matrixValidation.valid) addError(errors, "matrix.invalid", "ตารางวงเงินอนุมัติที่ยืนยันแล้วไม่ถูกต้อง");
    else if (Number.isSafeInteger(draft.amount) && draft.amount > 0) {
      amountBand = findAmountBand(matrix, draft.amount);
      if (!amountBand) addError(errors, "amount.outside_bands", "จำนวนเงินไม่อยู่ในช่วงวงเงินอนุมัติที่กำหนด");
    }
  } else {
    warnings.push(Object.freeze({ code: "matrix.unconfirmed", message: "ยังไม่ได้ยืนยันตารางวงเงิน จึงยังตรวจสอบจำนวนผู้อนุมัติตามวงเงินจริงไม่ได้" }));
  }

  const authority = context.assignments || [];
  const at = context.at || draft.transactionDate;
  const creatorId = context.creatorId;
  const reviewerId = context.reviewerId;
  const finalApproverIds = Array.isArray(context.finalApproverIds) ? context.finalApproverIds : [];
  let reviewerCheck = Object.freeze({ authorized: false, reason: "not_checked" });
  let approverChecks = [];
  if (context.requireAuthority === true) {
    reviewerCheck = resolveFinanceAuthority(authority, {
      principalId: reviewerId, fund: draft.fund, transactionType: draft.transactionType, stage: "review", at
    });
    if (!reviewerCheck.authorized) addError(errors, "authority.reviewer", "ไม่พบผู้ตรวจสอบที่มีอำนาจตามกองทุน ประเภทรายการ และช่วงเวลานี้");
    if (!Array.isArray(finalApproverIds) || finalApproverIds.length === 0) {
      addError(errors, "authority.approver_missing", "ต้องระบุผู้อนุมัติขั้นสุดท้าย");
    } else {
      approverChecks = finalApproverIds.map(principalId => resolveFinanceAuthority(authority, {
        principalId, fund: draft.fund, transactionType: draft.transactionType, stage: "final_approve", at
      }));
      if (approverChecks.some(result => !result.authorized)) addError(errors, "authority.approver", "มีผู้อนุมัติขั้นสุดท้ายที่ไม่มีอำนาจตามขอบเขตหรือช่วงเวลา");
    }
    const separation = checkFinanceSeparationOfDuties({ creatorId, reviewerId, finalApproverIds });
    if (!separation.valid) separation.errors.forEach(message => addError(errors, "separation_of_duties", message));
    if (amountBand && finalApproverIds.length !== amountBand.finalApproverCount) {
      addError(errors, "authority.approver_count", "จำนวนผู้อนุมัติไม่ตรงตามช่วงวงเงิน");
    }
    if (amountBand && Array.isArray(amountBand.finalApproverRoles)) {
      const expected = amountBand.finalApproverRoles;
      if (approverChecks.some((result, index) => result.authorized &&
        !expected.includes(result.authorityRole))) {
        addError(errors, "authority.approver_role", "ตำแหน่งผู้อนุมัติไม่ตรงตามช่วงวงเงิน");
      }
    }
  } else {
    warnings.push(Object.freeze({ code: "authority.not_enforced", message: "ยังไม่ได้เปิดตรวจอำนาจผู้ตรวจสอบ/ผู้อนุมัติในบริบทนี้" }));
  }

  if (context.policyConfirmed !== true) {
    warnings.push(Object.freeze({ code: "policy.unconfirmed", message: "กติกาการอนุมัติยังเป็นร่าง ต้องให้คณะกรรมการยืนยันก่อนใช้งานจริง" }));
  }

  const valid = errors.length === 0;
  return Object.freeze({
    valid,
    ready: valid && context.policyConfirmed === true && context.requireAuthority === true && matrix?.status === "confirmed",
    errors: Object.freeze(errors),
    warnings: Object.freeze(warnings),
    checks: Object.freeze({
      fund: FUNDS.has(draft.fund),
      transactionType: TYPES.has(draft.transactionType),
      amount: Number.isSafeInteger(draft.amount) && draft.amount > 0,
      date: isIsoDate(draft.transactionDate),
      reference: typeof draft.reference === "string" && !!draft.reference.trim() && draft.reference.length <= 80,
      amountBand: amountBand ? Object.freeze({ minAmount: amountBand.minAmount, maxAmount: amountBand.maxAmount }) : null,
      reviewerAuthorized: reviewerCheck.authorized,
      approversAuthorized: approverChecks.length > 0 && approverChecks.every(result => result.authorized)
    })
  });
}
