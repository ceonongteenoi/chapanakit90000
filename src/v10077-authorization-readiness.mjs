const REQUIRED_DECISIONS = Object.freeze([
  "reviewer_capability",
  "correction_workflow",
  "cancellation_policy",
  "applicant_self_service",
  "admin_emergency_override",
  "two_person_decision",
]);

const REQUIRED_EVIDENCE = Object.freeze([
  "route_and_edge_function_mapping",
  "column_grants_and_rls_review",
  "transactional_decision_path",
  "atomic_audit_event",
  "isolated_postgrest_authorization_tests",
  "independent_security_review",
  "explicit_release_approval",
]);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Evaluate whether the proposed application-authorization contract may move
 * from design into an isolated implementation phase. This is a pure gate:
 * it performs no I/O and never authorizes Production deployment by itself.
 */
export function evaluateAuthorizationReadiness(input) {
  if (!isRecord(input)) {
    return { ready: false, productionAllowed: false, reason: "invalid_readiness_record", missingDecisions: [...REQUIRED_DECISIONS], missingEvidence: [...REQUIRED_EVIDENCE] };
  }

  const decisions = isRecord(input.decisions) ? input.decisions : {};
  const evidence = isRecord(input.evidence) ? input.evidence : {};
  const missingDecisions = REQUIRED_DECISIONS.filter((key) => decisions[key] !== "approved");
  const missingEvidence = REQUIRED_EVIDENCE.filter((key) => evidence[key] !== true);
  const ready = missingDecisions.length === 0 && missingEvidence.length === 0;

  return {
    ready,
    productionAllowed: false,
    reason: ready ? "isolated_implementation_review_required" : "readiness_requirements_incomplete",
    missingDecisions,
    missingEvidence,
  };
}

export function getAuthorizationReadinessRequirements() {
  return {
    decisions: [...REQUIRED_DECISIONS],
    evidence: [...REQUIRED_EVIDENCE],
    productionAllowedByThisGate: false,
  };
}
