const BLOCKING_STATUSES = new Set(["submitted", "under_review", "approved"]);
const REAPPLY_STATUSES = new Set(["draft", "rejected", "cancelled"]);
const CLOSED_FUNDS = new Set(["BAN_LAO", "NONG_BUA", "PA_FAEK"]);
const EXPLICIT_GRANT_FUNDS = new Set(["CENTRAL", "LAD_BUA_KHAO"]);

export function checkSameFundDuplicate(statuses = []) {
  if (!Array.isArray(statuses)) return { allowed: false, reason: "unknown_status_shape" };
  for (const raw of statuses) {
    if (typeof raw !== "string") return { allowed: false, reason: "unknown_status" };
    const status = raw.trim().toLowerCase();
    if (BLOCKING_STATUSES.has(status)) return { allowed: false, reason: "existing_application_blocks" };
    if (!REAPPLY_STATUSES.has(status)) return { allowed: false, reason: "unknown_status" };
  }
  return { allowed: true, reason: "reapplication_allowed" };
}

export function checkFundAccess(fundId, actor, fund) {
  if (!actor || actor.isActive !== true || actor.canCreateApplications !== true) {
    return { allowed: false, reason: "actor_not_authorized" };
  }
  if (!fund || fund.active !== true || CLOSED_FUNDS.has(fundId)) {
    return { allowed: false, reason: "fund_unavailable" };
  }
  if (EXPLICIT_GRANT_FUNDS.has(fundId)) {
    return actor.fundGrants?.includes(fundId)
      ? { allowed: true, reason: "explicit_grant" }
      : { allowed: false, reason: "explicit_grant_required" };
  }
  if (fund.scope === "local") {
    return actor.trustedTambonId && actor.trustedTambonId === fund.tambonId
      ? { allowed: true, reason: "trusted_tambon_match" }
      : { allowed: false, reason: "tambon_scope_mismatch" };
  }
  return { allowed: false, reason: "unknown_fund_scope" };
}

export function planModelBSubmission({
  fundIds,
  actor,
  fundsById,
  duplicateStatusesByFund = {},
  crossFundMatches = [],
  mode,
  simulatedWriteFailures = [],
}) {
  if (!["all_or_nothing", "partial_success"].includes(mode)) {
    throw new Error("mode must be explicitly selected");
  }
  if (!Array.isArray(fundIds) || fundIds.length === 0 || fundIds.some(x => typeof x !== "string" || !x.trim())) {
    return { mode, committedFundIds: [], rejected: [{ fundId: null, reason: "invalid_fund_selection" }], warnings: [], atomic: mode === "all_or_nothing" };
  }
  if (new Set(fundIds).size !== fundIds.length) {
    return { mode, committedFundIds: [], rejected: [{ fundId: null, reason: "duplicate_fund_selection" }], warnings: [], atomic: mode === "all_or_nothing" };
  }

  const warnings = crossFundMatches.length
    ? [{ type: "cross_fund_identity_match", fundIds: [...new Set(crossFundMatches)] }]
    : [];
  const eligible = [];
  const rejected = [];

  for (const fundId of fundIds) {
    const access = checkFundAccess(fundId, actor, fundsById?.[fundId]);
    if (!access.allowed) {
      rejected.push({ fundId, reason: access.reason });
      continue;
    }
    const duplicate = checkSameFundDuplicate(duplicateStatusesByFund[fundId] ?? []);
    if (!duplicate.allowed) {
      rejected.push({ fundId, reason: duplicate.reason });
      continue;
    }
    eligible.push(fundId);
  }

  if (mode === "all_or_nothing" && rejected.length) {
    return { mode, committedFundIds: [], rejected, warnings, atomic: true, rolledBack: true };
  }

  const failedWrites = new Set(simulatedWriteFailures);
  if (mode === "all_or_nothing" && eligible.some(id => failedWrites.has(id))) {
    return {
      mode,
      committedFundIds: [],
      rejected: [...rejected, ...eligible.filter(id => failedWrites.has(id)).map(fundId => ({ fundId, reason: "simulated_database_failure" }))],
      warnings,
      atomic: true,
      rolledBack: true,
    };
  }

  const committedFundIds = eligible.filter(id => !failedWrites.has(id));
  if (mode === "partial_success") {
    rejected.push(...eligible.filter(id => failedWrites.has(id)).map(fundId => ({ fundId, reason: "simulated_database_failure" })));
  }
  return {
    mode,
    committedFundIds,
    rejected,
    warnings,
    atomic: mode === "all_or_nothing",
    rolledBack: false,
  };
}
