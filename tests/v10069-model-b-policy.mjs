/**
 * V100.69 — Pure Model B submission policy.
 * This module plans a submission only; it performs no I/O and writes no data.
 * All identifiers and fingerprints in tests must be synthetic.
 */
export const BLOCKING_STATUSES = new Set(['submitted', 'under_review', 'approved']);
export const REAPPLY_STATUSES = new Set(['draft', 'rejected', 'cancelled']);
const SUPPLEMENTARY_CODES = new Set(['BAN_LAO', 'NONG_BUA']);
const INACTIVE_CODES = new Set(['PA_FAEK']);
const EXPLICIT_GRANT_CODES = new Set(['CENTRAL', 'LAD_BUA_KHAO']);

function fail(code, fundId, message) {
  return { code, fundId: fundId ?? null, message };
}

export function evaluateSameIdentityDuplicates({ identityFingerprint, fundId, existingApplications }) {
  if (typeof identityFingerprint !== 'string' || !identityFingerprint ||
      typeof fundId !== 'string' || !fundId || !Array.isArray(existingApplications)) {
    return { allowed: false, warnings: [], errors: [fail('INVALID_DUPLICATE_SCOPE', fundId, 'ไม่สามารถยืนยันขอบเขตการตรวจสมัครซ้ำได้')] };
  }

  const matches = existingApplications.filter(row =>
    row && row.identityFingerprint === identityFingerprint
  );
  const warnings = [];
  const errors = [];

  for (const row of matches) {
    if (typeof row.fundId !== 'string' || !row.fundId) {
      errors.push(fail('AMBIGUOUS_LEGACY_FUND', fundId, 'พบประวัติที่ไม่สามารถระบุกองทุนได้ ต้องตรวจสอบก่อน'));
      continue;
    }
    if (row.fundId !== fundId) {
      warnings.push(fail('CROSS_FUND_MATCH', fundId, 'พบประวัติในกองทุนอื่น ไม่ปิดกั้นการสมัคร'));
      continue;
    }
    if (REAPPLY_STATUSES.has(row.status)) continue;
    // Blocking, null, malformed, and future statuses all fail closed.
    errors.push(fail('SAME_FUND_DUPLICATE', fundId, 'พบใบสมัครกองทุนเดียวกันที่ยังไม่อนุญาตให้สมัครซ้ำ'));
  }

  return { allowed: errors.length === 0, warnings, errors };
}

function fundAuthorizationError(fund, actor) {
  if (!fund || typeof fund.id !== 'string' || !fund.id) return fail('UNKNOWN_FUND', fund?.id, 'ไม่พบกองทุน');
  if (fund.active !== true || INACTIVE_CODES.has(fund.code) || SUPPLEMENTARY_CODES.has(fund.code)) {
    return fail('FUND_NOT_AVAILABLE', fund.id, 'กองทุนนี้ไม่เปิดรับสมัครใหม่');
  }
  if (!actor || actor.active !== true || typeof actor.userId !== 'string' || !actor.userId) {
    return fail('INACTIVE_ACTOR', fund.id, 'บัญชีผู้สมัครไม่มีสิทธิ์ดำเนินการ');
  }
  if (actor.canCreateApplications !== true) {
    return fail('APPLICATION_CREATE_PERMISSION_REQUIRED', fund.id, 'บัญชีนี้ไม่มีสิทธิ์สร้างใบสมัคร');
  }
  if (EXPLICIT_GRANT_CODES.has(fund.code)) {
    const grants = Array.isArray(actor.explicitFundGrants) ? actor.explicitFundGrants : [];
    if (!grants.includes(fund.id)) return fail('EXPLICIT_GRANT_REQUIRED', fund.id, 'บัญชีนี้ยังไม่ได้รับสิทธิ์กองทุน');
    return null;
  }
  if (!fund.isCentral && fund.tambonId && actor.tambonId === fund.tambonId) return null;
  return fail('TAMBON_SCOPE_DENIED', fund.id, 'กองทุนอยู่นอกเขตตำบลที่บัญชีได้รับมอบหมาย');
}

/**
 * Returns an all-or-nothing plan. A successful result has exactly one
 * application descriptor per selected fund, each with its own lifecycle.
 */
export function planPerFundSubmission({
  selectedFundIds, funds, actor, identityFingerprint, existingApplications
}) {
  if (!Array.isArray(selectedFundIds) || selectedFundIds.length === 0 ||
      !Array.isArray(funds) || !Array.isArray(existingApplications)) {
    return { ok: false, applications: [], warnings: [], errors: [fail('INVALID_REQUEST', null, 'ข้อมูลคำขอไม่ครบถ้วน')] };
  }

  const uniqueIds = [...new Set(selectedFundIds)];
  const errors = [];
  const warnings = [];
  if (uniqueIds.length !== selectedFundIds.length) {
    errors.push(fail('DUPLICATE_SELECTED_FUND', null, 'เลือกกองทุนซ้ำในคำขอเดียวกัน'));
  }

  const selectedFunds = uniqueIds.map(id => funds.find(fund => fund?.id === id));
  for (let i = 0; i < uniqueIds.length; i++) {
    const fundId = uniqueIds[i];
    const fund = selectedFunds[i];
    const authError = fundAuthorizationError(fund, actor);
    if (authError) errors.push(authError);
    const duplicate = evaluateSameIdentityDuplicates({
      identityFingerprint, fundId, existingApplications
    });
    warnings.push(...duplicate.warnings);
    errors.push(...duplicate.errors);
  }

  if (errors.length) return { ok: false, applications: [], warnings, errors };

  return {
    ok: true,
    warnings,
    errors: [],
    applications: selectedFunds.map(fund => ({
      fundId: fund.id,
      initialStatus: 'submitted',
      independentLifecycle: true
    }))
  };
}
