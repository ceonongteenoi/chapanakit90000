import test from "node:test";
import assert from "node:assert/strict";
import {
  ROLES, inScope, canViewMetadata, canViewSourceDocument,
  evaluateReview, evaluateApproval, makeAuditEvent
} from "../preview/v10114-evidence-access-policy.mjs";

const record = {
  ref: "EVREF-TEST", fund: "4-tambon", createdBy: "capture-01",
  consent: "active", evidenceComplete: true
};
const capture = { id: "capture-01", role: ROLES.CAPTURE, funds: ["4-tambon"] };
const reviewer = { id: "reviewer-01", role: ROLES.REVIEW, funds: ["4-tambon"] };
const approver = { id: "approver-01", role: ROLES.APPROVE, funds: ["4-tambon"] };
const auditor = { id: "auditor-01", role: ROLES.AUDIT, funds: ["4-tambon"] };

test("metadata access is scoped to assigned fund", () => {
  assert.equal(canViewMetadata(auditor, record), true);
  assert.equal(canViewMetadata({ ...auditor, funds: ["lad-bua-khao"] }, record), false);
  assert.equal(inScope(reviewer, record), true);
});

test("unknown roles and missing actors fail closed", () => {
  assert.equal(canViewMetadata({ id: "x", role: "superuser", funds: ["4-tambon"] }, record), false);
  assert.equal(canViewMetadata(null, record), false);
});

test("capture role cannot review its own evidence", () => {
  assert.equal(evaluateReview(capture, record).allowed, false);
  assert.equal(evaluateReview(capture, record).reason, "ROLE_NOT_AUTHORIZED");
  assert.equal(evaluateReview({ ...reviewer, id: record.createdBy }, record).reason, "SEPARATION_OF_DUTIES");
});

test("reviewer can mark complete active evidence ready for approval", () => {
  assert.deepEqual(evaluateReview(reviewer, record), {
    allowed: true, outcome: "READY_FOR_APPROVAL", reason: "EVIDENCE_COMPLETE"
  });
});

test("withdrawn or unknown consent is always blocked", () => {
  for (const consent of ["withdrawn", "unknown", "expired"]) {
    assert.equal(evaluateReview(reviewer, { ...record, consent }).reason, "CONSENT_NOT_ACTIVE");
  }
});

test("incomplete evidence remains needs-review and cannot be approved", () => {
  const review = evaluateReview(reviewer, { ...record, evidenceComplete: false });
  assert.equal(review.outcome, "NEEDS_REVIEW");
  assert.equal(evaluateApproval(approver, record, { ...review, reviewedBy: reviewer.id }).reason, "REVIEW_NOT_READY");
});

test("approver must be a different person from creator and reviewer", () => {
  const review = { outcome: "READY_FOR_APPROVAL", reviewedBy: reviewer.id };
  assert.equal(evaluateApproval({ ...approver, id: record.createdBy }, record, review).reason, "SEPARATION_OF_DUTIES");
  assert.equal(evaluateApproval({ ...approver, id: reviewer.id }, record, review).reason, "SEPARATION_OF_DUTIES");
  assert.equal(evaluateApproval(approver, record, review).outcome, "APPROVAL_ELIGIBLE");
});

test("approval fails closed if consent is withdrawn after review", () => {
  const review = { outcome: "READY_FOR_APPROVAL", reviewedBy: reviewer.id };
  assert.equal(evaluateApproval(approver, { ...record, consent: "withdrawn" }, review).reason, "CONSENT_NOT_ACTIVE");
});

test("source documents are never accessible in this preview", () => {
  assert.equal(canViewSourceDocument(capture, record), false);
  assert.equal(canViewSourceDocument(approver, record), false);
});

test("audit event uses an explicit privacy allowlist", () => {
  const event = makeAuditEvent({
    eventId: "AUD-1", recordRef: "EVREF-TEST", actorRole: ROLES.REVIEW,
    action: "REVIEW", outcome: "READY_FOR_APPROVAL", reasonCode: "OK",
    createdAt: "fixture-time", nationalId: "must-not-appear",
    phone: "must-not-appear", messageBody: "must-not-appear"
  });
  assert.equal("nationalId" in event, false);
  assert.equal("phone" in event, false);
  assert.equal("messageBody" in event, false);
  assert.equal(Object.isFrozen(event), true);
});
