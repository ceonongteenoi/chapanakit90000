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

function isPlainRecord(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function readOwnRecordField(record, key) {
  const descriptor = Object.getOwnPropertyDescriptor(record, key);
  if (!descriptor || !Object.hasOwn(descriptor, "value")) return {};
  return isPlainRecord(descriptor.value) ? descriptor.value : {};
}

function invalidResult() {
  return {
    ready: false,
    productionAllowed: false,
    reason: "invalid_readiness_record",
    missingDecisions: [...REQUIRED_DECISIONS],
    missingEvidence: [...REQUIRED_EVIDENCE],
  };
}

/**
 * Pure fail-closed gate. It reads only own data properties, never invokes
 * caller-provided getters, performs no I/O, and never authorizes Production.
 */
export function evaluateAuthorizationReadiness(input) {
  try {
    if (!isPlainRecord(input)) return invalidResult();

    const decisions = readOwnRecordField(input, "decisions");
    const evidence = readOwnRecordField(input, "evidence");
    const missingDecisions = REQUIRED_DECISIONS.filter((key) => {
      const descriptor = Object.getOwnPropertyDescriptor(decisions, key);
      return !descriptor || !Object.hasOwn(descriptor, "value") || descriptor.value !== "approved";
    });
    const missingEvidence = REQUIRED_EVIDENCE.filter((key) => {
      const descriptor = Object.getOwnPropertyDescriptor(evidence, key);
      return !descriptor || !Object.hasOwn(descriptor, "value") || descriptor.value !== true;
    });
    const ready = missingDecisions.length === 0 && missingEvidence.length === 0;

    return {
      ready,
      productionAllowed: false,
      reason: ready ? "isolated_implementation_review_required" : "readiness_requirements_incomplete",
      missingDecisions,
      missingEvidence,
    };
  } catch {
    // Proxies and hostile objects may throw from reflection traps; deny safely.
    return invalidResult();
  }
}

export function getAuthorizationReadinessRequirements() {
  return {
    decisions: [...REQUIRED_DECISIONS],
    evidence: [...REQUIRED_EVIDENCE],
    productionAllowedByThisGate: false,
  };
}
