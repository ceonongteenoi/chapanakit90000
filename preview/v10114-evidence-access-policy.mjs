export const ROLES = Object.freeze({
  CAPTURE: "evidence_capture",
  REVIEW: "evidence_reviewer",
  APPROVE: "evidence_approver",
  AUDIT: "evidence_auditor"
});

const ALLOWED_AUDIT_FIELDS = new Set([
  "eventId", "recordRef", "actorRole", "action", "outcome", "reasonCode", "createdAt"
]);

export function inScope(actor, record) {
  return Boolean(actor && record && Array.isArray(actor.funds) && actor.funds.includes(record.fund));
}

export function canViewMetadata(actor, record) {
  return Boolean(actor && record && inScope(actor, record) &&
    [ROLES.CAPTURE, ROLES.REVIEW, ROLES.APPROVE, ROLES.AUDIT].includes(actor.role));
}

// Raw source documents are deliberately unavailable in this static preview.
export function canViewSourceDocument() {
  return false;
}

export function evaluateReview(actor, record) {
  if (!actor || actor.role !== ROLES.REVIEW) return { allowed: false, outcome: "BLOCKED", reason: "ROLE_NOT_AUTHORIZED" };
  if (!inScope(actor, record)) return { allowed: false, outcome: "BLOCKED", reason: "FUND_SCOPE_MISMATCH" };
  if (!record || actor.id === record.createdBy) return { allowed: false, outcome: "BLOCKED", reason: "SEPARATION_OF_DUTIES" };
  if (record.consent !== "active") return { allowed: false, outcome: "BLOCKED", reason: "CONSENT_NOT_ACTIVE" };
  if (!record.evidenceComplete) return { allowed: true, outcome: "NEEDS_REVIEW", reason: "EVIDENCE_INCOMPLETE" };
  return { allowed: true, outcome: "READY_FOR_APPROVAL", reason: "EVIDENCE_COMPLETE" };
}

export function evaluateApproval(actor, record, review) {
  if (!actor || actor.role !== ROLES.APPROVE) return { allowed: false, outcome: "BLOCKED", reason: "ROLE_NOT_AUTHORIZED" };
  if (!inScope(actor, record)) return { allowed: false, outcome: "BLOCKED", reason: "FUND_SCOPE_MISMATCH" };
  if (!record || actor.id === record.createdBy || (review && actor.id === review.reviewedBy)) {
    return { allowed: false, outcome: "BLOCKED", reason: "SEPARATION_OF_DUTIES" };
  }
  if (!review || review.outcome !== "READY_FOR_APPROVAL") {
    return { allowed: false, outcome: "BLOCKED", reason: "REVIEW_NOT_READY" };
  }
  if (record.consent !== "active") return { allowed: false, outcome: "BLOCKED", reason: "CONSENT_NOT_ACTIVE" };
  return { allowed: true, outcome: "APPROVAL_ELIGIBLE", reason: "ALL_GATES_PASSED" };
}

export function makeAuditEvent(input) {
  const event = {};
  for (const key of Object.keys(input || {})) {
    if (ALLOWED_AUDIT_FIELDS.has(key)) event[key] = input[key];
  }
  return Object.freeze(event);
}
