import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateAuthorizationReadiness,
  getAuthorizationReadinessRequirements,
} from "../src/v10077-authorization-readiness.mjs";

const completeInput = () => {
  const requirements = getAuthorizationReadinessRequirements();
  return {
    decisions: Object.fromEntries(requirements.decisions.map((key) => [key, "approved"])),
    evidence: Object.fromEntries(requirements.evidence.map((key) => [key, true])),
  };
};

test("missing input fails closed and never enables Production", () => {
  const result = evaluateAuthorizationReadiness(null);
  assert.equal(result.ready, false);
  assert.equal(result.productionAllowed, false);
  assert.equal(result.reason, "invalid_readiness_record");
  assert.ok(result.missingDecisions.length > 0);
  assert.ok(result.missingEvidence.length > 0);
});

test("the current unapproved design cannot pass the readiness gate", () => {
  const result = evaluateAuthorizationReadiness({ decisions: {}, evidence: {} });
  assert.equal(result.ready, false);
  assert.equal(result.productionAllowed, false);
  assert.equal(result.reason, "readiness_requirements_incomplete");
  assert.equal(result.missingDecisions.length, 6);
  assert.equal(result.missingEvidence.length, 7);
});

test("every governance decision must be explicitly approved", () => {
  const input = completeInput();
  input.decisions.correction_workflow = "pending";
  input.decisions.admin_emergency_override = true;
  const result = evaluateAuthorizationReadiness(input);
  assert.equal(result.ready, false);
  assert.deepEqual(result.missingDecisions, ["correction_workflow", "admin_emergency_override"]);
});

test("every technical evidence item must be explicitly true", () => {
  const input = completeInput();
  input.evidence.column_grants_and_rls_review = false;
  delete input.evidence.atomic_audit_event;
  const result = evaluateAuthorizationReadiness(input);
  assert.equal(result.ready, false);
  assert.deepEqual(result.missingEvidence, ["column_grants_and_rls_review", "atomic_audit_event"]);
});

test("even a complete gate only permits a separate isolated implementation review", () => {
  const result = evaluateAuthorizationReadiness(completeInput());
  assert.equal(result.ready, true);
  assert.equal(result.reason, "isolated_implementation_review_required");
  assert.equal(result.productionAllowed, false);
});

test("unknown extra fields cannot substitute for required decisions or evidence", () => {
  const result = evaluateAuthorizationReadiness({
    decisions: { allApproved: true },
    evidence: { allTestsPassed: true },
    productionAllowed: true,
  });
  assert.equal(result.ready, false);
  assert.equal(result.productionAllowed, false);
  assert.equal(result.missingDecisions.length, 6);
  assert.equal(result.missingEvidence.length, 7);
});

test("requirements enumerate the unresolved governance and implementation gates", () => {
  const requirements = getAuthorizationReadinessRequirements();
  assert.deepEqual(requirements.decisions, [
    "reviewer_capability",
    "correction_workflow",
    "cancellation_policy",
    "applicant_self_service",
    "admin_emergency_override",
    "two_person_decision",
  ]);
  assert.deepEqual(requirements.evidence, [
    "route_and_edge_function_mapping",
    "column_grants_and_rls_review",
    "transactional_decision_path",
    "atomic_audit_event",
    "isolated_postgrest_authorization_tests",
    "independent_security_review",
    "explicit_release_approval",
  ]);
  assert.equal(requirements.productionAllowedByThisGate, false);
});

test("non-plain records with inherited values are rejected", () => {
  const complete = completeInput();
  const decisions = Object.assign(Object.create({ reviewer_capability: "approved" }), complete.decisions);
  const evidence = Object.assign(Object.create({ route_and_edge_function_mapping: true }), complete.evidence);
  delete decisions.reviewer_capability;
  delete evidence.route_and_edge_function_mapping;
  const result = evaluateAuthorizationReadiness({ decisions, evidence });
  assert.equal(result.ready, false);
  assert.equal(result.productionAllowed, false);
  assert.equal(result.reason, "readiness_requirements_incomplete");
  assert.equal(result.missingDecisions.length, 6);
  assert.equal(result.missingEvidence.length, 7);
});

test("accessor properties are not invoked or accepted as evidence", () => {
  let invoked = false;
  const decisions = completeInput().decisions;
  Object.defineProperty(decisions, "reviewer_capability", {
    enumerable: true,
    get() { invoked = true; return "approved"; },
  });
  const result = evaluateAuthorizationReadiness({ decisions, evidence: completeInput().evidence });
  assert.equal(invoked, false);
  assert.equal(result.ready, false);
  assert.deepEqual(result.missingDecisions, ["reviewer_capability"]);
});

test("throwing proxy reflection traps fail closed", () => {
  const hostile = new Proxy({}, {
    getPrototypeOf() { throw new Error("blocked reflection"); },
  });
  const result = evaluateAuthorizationReadiness(hostile);
  assert.equal(result.ready, false);
  assert.equal(result.productionAllowed, false);
  assert.equal(result.reason, "invalid_readiness_record");
  assert.equal(result.missingDecisions.length, 6);
  assert.equal(result.missingEvidence.length, 7);
});
