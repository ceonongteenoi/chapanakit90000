import test from "node:test";
import assert from "node:assert/strict";
import {
  authorizeApplicationAction,
  validateIntakePatch,
  getAuthorizationContract,
} from "../src/v10075-authorization-policy.mjs";

const app = (overrides = {}) => ({
  id: "synthetic-app-001",
  status: "draft",
  scopeType: "local",
  tambonId: "synthetic-tambon-a",
  applicantUserId: "synthetic-applicant",
  ...overrides,
});

const actor = (overrides = {}) => ({
  userId: "synthetic-actor",
  kind: "staff",
  isActive: true,
  trustedTambonId: "synthetic-tambon-a",
  permissions: [],
  ...overrides,
});

test("registrar can edit and submit intake but cannot review or decide", () => {
  const registrar = actor({ permissions: ["applications.update", "applications.create"] });
  assert.equal(authorizeApplicationAction({ actor: registrar, application: app(), action: "edit_intake" }).allowed, true);
  assert.equal(authorizeApplicationAction({ actor: registrar, application: app(), action: "submit" }).allowed, true);
  assert.equal(authorizeApplicationAction({ actor: registrar, application: app({ status: "under_review" }), action: "approve" }).allowed, false);
  assert.equal(authorizeApplicationAction({ actor: registrar, application: app({ status: "submitted" }), action: "start_review" }).reason, "missing_required_permission");
});

test("reviewer can start review only with explicit review capability", () => {
  const reviewer = actor({ permissions: ["applications.review"] });
  const result = authorizeApplicationAction({ actor: reviewer, application: app({ status: "submitted" }), action: "start_review" });
  assert.deepEqual({ allowed: result.allowed, to: result.to }, { allowed: true, to: "under_review" });
  assert.equal(authorizeApplicationAction({ actor: reviewer, application: app({ status: "under_review" }), action: "approve" }).allowed, false);
});

test("approver needs explicit approvals.decide and a valid under-review state", () => {
  const approver = actor({ kind: "executive", permissions: ["approvals.decide"] });
  assert.equal(authorizeApplicationAction({ actor: approver, application: app({ status: "under_review" }), action: "approve" }).to, "approved");
  assert.equal(authorizeApplicationAction({ actor: approver, application: app({ status: "under_review" }), action: "reject" }).to, "rejected");
  assert.equal(authorizeApplicationAction({ actor: approver, application: app({ status: "submitted" }), action: "approve" }).reason, "invalid_state_transition");
});

test("admin role label alone never grants final decision authority", () => {
  const admin = actor({ kind: "admin", permissions: ["applications.update", "applications.create"] });
  assert.equal(authorizeApplicationAction({ actor: admin, application: app({ status: "under_review" }), action: "approve" }).allowed, false);
});

test("auditor remains read-only", () => {
  const auditor = actor({ kind: "auditor", permissions: ["applications.read", "audit.read"] });
  for (const action of ["edit_intake", "submit", "start_review", "approve", "reject", "cancel"]) {
    assert.equal(authorizeApplicationAction({ actor: auditor, application: app({ status: action === "edit_intake" ? "draft" : action === "submit" ? "draft" : action === "start_review" ? "submitted" : "under_review" }), action }).allowed, false);
  }
});

test("applicant can edit and submit only their own draft", () => {
  const applicant = actor({ kind: "applicant", userId: "synthetic-applicant", permissions: [] });
  assert.equal(authorizeApplicationAction({ actor: applicant, application: app(), action: "edit_intake" }).allowed, true);
  assert.equal(authorizeApplicationAction({ actor: applicant, application: app(), action: "submit" }).reason, "missing_required_permission");
  const selfSubmitter = actor({ kind: "applicant", userId: "synthetic-applicant", permissions: ["applications.self_submit"] });
  assert.equal(authorizeApplicationAction({ actor: selfSubmitter, application: app(), action: "submit" }).to, "submitted");
  assert.equal(authorizeApplicationAction({ actor: applicant, application: app({ applicantUserId: "someone-else" }), action: "edit_intake" }).reason, "not_application_owner");
});

test("inactive and malformed actor context fails closed", () => {
  assert.equal(authorizeApplicationAction({ actor: actor({ isActive: false }), application: app(), action: "edit_intake" }).reason, "invalid_or_inactive_actor");
  assert.equal(authorizeApplicationAction({ actor: { isActive: true }, application: app(), action: "edit_intake" }).allowed, false);
});

test("local tambon mismatch and unrecognized scope fail closed", () => {
  const wrongTambon = actor({ permissions: ["applications.update"], trustedTambonId: "synthetic-tambon-b" });
  assert.equal(authorizeApplicationAction({ actor: wrongTambon, application: app(), action: "edit_intake" }).reason, "scope_mismatch");
  assert.equal(authorizeApplicationAction({ actor: actor({ permissions: ["applications.update"] }), application: app({ scopeType: "unknown" }), action: "edit_intake" }).reason, "scope_mismatch");
});

test("central scope requires a separate explicit scope capability", () => {
  const noGrant = actor({ permissions: ["approvals.decide"] });
  const grant = actor({ permissions: ["approvals.decide", "applications.scope.central"] });
  const centralApp = app({ status: "under_review", scopeType: "central" });
  assert.equal(authorizeApplicationAction({ actor: noGrant, application: centralApp, action: "approve" }).allowed, false);
  assert.equal(authorizeApplicationAction({ actor: grant, application: centralApp, action: "approve" }).allowed, true);
});

test("cancellation requires explicit capability and is limited to non-terminal states", () => {
  const registrar = actor({ permissions: ["applications.update"] });
  const canceller = actor({ permissions: ["applications.cancel"] });
  assert.equal(authorizeApplicationAction({ actor: registrar, application: app(), action: "cancel" }).allowed, false);
  assert.equal(authorizeApplicationAction({ actor: canceller, application: app(), action: "cancel" }).to, "cancelled");
  assert.equal(authorizeApplicationAction({ actor: canceller, application: app({ status: "approved" }), action: "cancel" }).reason, "terminal_application_state");
});

test("unknown states and unsupported correction workflow fail closed", () => {
  const reviewer = actor({ permissions: ["applications.review", "applications.return_for_correction"] });
  assert.equal(authorizeApplicationAction({ actor: reviewer, application: app({ status: "legacy_unknown" }), action: "start_review" }).reason, "unknown_application_status");
  assert.equal(authorizeApplicationAction({ actor: reviewer, application: app({ status: "under_review" }), action: "return_for_correction" }).reason, "unknown_or_unsupported_action");
});

test("generic intake patch rejects status and decision metadata", () => {
  assert.equal(validateIntakePatch({ applicant_name: "Synthetic" }).allowed, true);
  for (const field of ["status", "decided_at", "decision_note", "decided_by", "approval_metadata"]) {
    assert.equal(validateIntakePatch({ [field]: "tampered" }).reason, "protected_decision_field");
  }
});

test("contract exposes only established states and explicit transition capabilities", () => {
  const contract = getAuthorizationContract();
  assert.deepEqual(new Set(contract.knownStates), new Set(["draft", "submitted", "under_review", "approved", "rejected", "cancelled"]));
  assert.equal(contract.transitions.approve.permission, "approvals.decide");
  assert.equal(contract.transitions.start_review.permission, "applications.review");
  assert.equal(contract.transitions.cancel.permission, "applications.cancel");
  assert.equal(contract.knownStates.includes("returned_for_correction"), false);
});
