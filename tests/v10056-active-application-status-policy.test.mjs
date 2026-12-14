import test from "node:test";
import assert from "node:assert/strict";
import { ACTIVE_APPLICATION_STATUSES, canApplyAgainForSameFund } from "../src/applications/active-status-policy.mjs";
import { classifyApplicationDuplicates } from "../src/applications/duplicate-policy.mjs";

const fingerprint = "hmac-sha256:v1:" + "a".repeat(64);

test("confirmed active statuses are exactly submitted, under_review, approved", () => {
  assert.deepEqual(ACTIVE_APPLICATION_STATUSES, ["submitted", "under_review", "approved"]);
});

test("draft, rejected and cancelled do not block a new same-fund application", () => {
  for (const status of ["draft", "rejected", "cancelled"]) {
    assert.equal(canApplyAgainForSameFund(status), true, status);
    const result = classifyApplicationDuplicates({
      identityFingerprint: fingerprint,
      candidateFundIds: ["CENTRAL"],
      existingApplications: [{ identityFingerprint: fingerprint, status, fundIds: ["CENTRAL"] }],
      activeStatuses: ACTIVE_APPLICATION_STATUSES,
    });
    assert.equal(result.blocked, false, status);
  }
});

test("submitted, under_review and approved block a new same-fund application", () => {
  for (const status of ["submitted", "under_review", "approved"]) {
    assert.equal(canApplyAgainForSameFund(status), false, status);
    const result = classifyApplicationDuplicates({
      identityFingerprint: fingerprint,
      candidateFundIds: ["CENTRAL"],
      existingApplications: [{ identityFingerprint: fingerprint, status, fundIds: ["CENTRAL"] }],
      activeStatuses: ACTIVE_APPLICATION_STATUSES,
    });
    assert.equal(result.blocked, true, status);
  }
});

test("an active application for another fund warns but does not block", () => {
  const result = classifyApplicationDuplicates({
    identityFingerprint: fingerprint,
    candidateFundIds: ["LAD_BUA_KHAO"],
    existingApplications: [{
      identityFingerprint: fingerprint,
      status: "submitted",
      fundIds: ["CENTRAL"],
    }],
    activeStatuses: ACTIVE_APPLICATION_STATUSES,
  });
  assert.equal(result.blocked, false);
  assert.equal(result.allowed, true);
  assert.equal(result.warnings.length, 1);
});

test("unknown statuses fail closed as active until explicitly classified", () => {
  assert.equal(canApplyAgainForSameFund("unknown"), false);
});
