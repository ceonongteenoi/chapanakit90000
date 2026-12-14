import test from "node:test";
import assert from "node:assert/strict";
import { classifyApplicationDuplicates } from "../src/applications/duplicate-policy.mjs";

const fingerprint = "hmac-sha256:v1:" + "a".repeat(64);
const otherFingerprint = "hmac-sha256:v1:" + "b".repeat(64);
const activeStatuses = ["pending", "approved", "under_review"];

test("blocks an exact identity match in any selected fund", () => {
  const result = classifyApplicationDuplicates({
    identityFingerprint: fingerprint,
    candidateFundIds: ["fund-A"],
    activeStatuses,
    existingApplications: [
      { reference: "APP-001", identityFingerprint: fingerprint, fundIds: ["fund-A"], status: "approved" },
    ],
  });
  assert.equal(result.blocked, true);
  assert.equal(result.allowed, false);
  assert.deepEqual(result.sameFundMatches, [{ reference: "APP-001", matchedFundIds: ["fund-A"] }]);
  assert.deepEqual(result.warnings, []);
});

test("warns but does not block when the same identity exists only in another fund", () => {
  const result = classifyApplicationDuplicates({
    identityFingerprint: fingerprint,
    candidateFundIds: ["fund-A"],
    activeStatuses,
    existingApplications: [
      { reference: "APP-002", identityFingerprint: fingerprint, fundIds: ["fund-B"], status: "approved" },
    ],
  });
  assert.equal(result.blocked, false);
  assert.equal(result.allowed, true);
  assert.deepEqual(result.sameFundMatches, []);
  assert.deepEqual(result.warnings, [{ reference: "APP-002", matchedFundIds: ["fund-B"] }]);
});

test("allows one application selecting multiple funds when no selected fund already has a match", () => {
  const result = classifyApplicationDuplicates({
    identityFingerprint: fingerprint,
    candidateFundIds: ["fund-A", "fund-B", "fund-C"],
    activeStatuses,
    existingApplications: [
      { reference: "APP-003", identityFingerprint: fingerprint, fundIds: ["fund-Z"], status: "approved" },
      { reference: "APP-004", identityFingerprint: otherFingerprint, fundIds: ["fund-A"], status: "approved" },
    ],
  });
  assert.equal(result.allowed, true);
  assert.equal(result.blocked, false);
  assert.equal(result.warnings.length, 1);
});

test("blocks same-fund match and still reports a different-fund warning", () => {
  const result = classifyApplicationDuplicates({
    identityFingerprint: fingerprint,
    candidateFundIds: ["fund-A", "fund-B"],
    activeStatuses,
    existingApplications: [
      { reference: "APP-005", identityFingerprint: fingerprint, fundIds: ["fund-A"], status: "pending" },
      { reference: "APP-006", identityFingerprint: fingerprint, fundIds: ["fund-Z"], status: "approved" },
    ],
  });
  assert.equal(result.blocked, true);
  assert.equal(result.warnings.length, 1);
});

test("allows reapplication for the explicitly approved terminal statuses", () => {
  const result = classifyApplicationDuplicates({
    identityFingerprint: fingerprint,
    candidateFundIds: ["fund-A"],
    activeStatuses: ["pending", "approved"],
    existingApplications: [
      { reference: "APP-007", identityFingerprint: fingerprint, fundIds: ["fund-A"], status: "rejected" },
    ],
  });
  assert.equal(result.allowed, true);
  assert.deepEqual(result.sameFundMatches, []);
});


test("blocks same-fund applications with an unknown status fail-closed", () => {
  for (const unknownStatus of ["awaiting_manual_check", "legacy_pending", null, ""]) {
    const result = classifyApplicationDuplicates({
      identityFingerprint: fingerprint,
      candidateFundIds: ["fund-A"],
      activeStatuses: ["submitted", "under_review", "approved"],
      existingApplications: [
        { reference: "APP-UNKNOWN", identityFingerprint: fingerprint, fundIds: ["fund-A"], status: unknownStatus },
      ],
    });
    assert.equal(result.blocked, true, "unknown status must block: " + String(unknownStatus));
    assert.equal(result.allowed, false);
  }
});

test("unknown status in another fund warns but does not block", () => {
  const result = classifyApplicationDuplicates({
    identityFingerprint: fingerprint,
    candidateFundIds: ["fund-A"],
    activeStatuses: ["submitted", "under_review", "approved"],
    existingApplications: [
      { reference: "APP-UNKNOWN-OTHER", identityFingerprint: fingerprint, fundIds: ["fund-B"], status: "legacy_pending" },
    ],
  });
  assert.equal(result.blocked, false);
  assert.equal(result.allowed, true);
  assert.deepEqual(result.warnings, [{ reference: "APP-UNKNOWN-OTHER", matchedFundIds: ["fund-B"] }]);
});


test("permits reapplication for all explicitly allowed terminal statuses", () => {
  for (const status of ["draft", "rejected", "cancelled"]) {
    const result = classifyApplicationDuplicates({
      identityFingerprint: fingerprint,
      candidateFundIds: ["fund-A"],
      activeStatuses,
      existingApplications: [
        { reference: "APP-TERMINAL", identityFingerprint: fingerprint, fundIds: ["fund-A"], status },
      ],
    });
    assert.equal(result.allowed, true, status);
    assert.equal(result.blocked, false, status);
  }
});

test("fails closed when an identity-linked application has no fund scope", () => {
  assert.throws(() => classifyApplicationDuplicates({
    identityFingerprint: fingerprint,
    candidateFundIds: ["fund-A"],
    activeStatuses,
    existingApplications: [
      { reference: "APP-MALFORMED", identityFingerprint: fingerprint, fundIds: [], status: "legacy_unknown" },
    ],
  }), /fundIds must not be empty/);
});

test("does not reveal identity fingerprint or unrelated record fields in results", () => {
  const result = classifyApplicationDuplicates({
    identityFingerprint: fingerprint,
    candidateFundIds: ["fund-A"],
    activeStatuses,
    existingApplications: [
      { reference: "APP-008", identityFingerprint: fingerprint, fundIds: ["fund-A", "fund-Z"], status: "approved", nationalId: "1234567890123", address: "private" },
    ],
  });
  const serialized = JSON.stringify(result);
  assert.doesNotMatch(serialized, /hmac-sha256|1234567890123|private/);
  assert.deepEqual(Object.keys(result).sort(), ["allowed", "blocked", "sameFundMatches", "warnings"]);
});

test("rejects raw ID numbers, unkeyed hashes, and malformed fingerprints", () => {
  for (const invalid of ["1234567890123", "a".repeat(64), "sha256:" + "a".repeat(64), "hmac-sha256:v1:xyz"]) {
    assert.throws(() => classifyApplicationDuplicates({
      identityFingerprint: invalid,
      candidateFundIds: ["fund-A"],
      activeStatuses,
      existingApplications: [],
    }), /versioned keyed HMAC/);
  }
});

test("requires explicit active-status policy and stable fund identifiers", () => {
  assert.throws(() => classifyApplicationDuplicates({
    identityFingerprint: fingerprint,
    candidateFundIds: [],
    activeStatuses,
    existingApplications: [],
  }), /must not be empty/);
  assert.throws(() => classifyApplicationDuplicates({
    identityFingerprint: fingerprint,
    candidateFundIds: ["fund-A"],
    activeStatuses: [],
    existingApplications: [],
  }), /activeStatuses must not be empty/);
  assert.throws(() => classifyApplicationDuplicates({
    identityFingerprint: fingerprint,
    candidateFundIds: ["fund-A"],
    activeStatuses,
    existingApplications: [{ identityFingerprint: fingerprint, fundIds: [""] , status: "approved" }],
  }), /fundIds must contain/);
});

console.log("V100.46 duplicate policy tests: PASS");
