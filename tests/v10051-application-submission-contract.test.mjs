import test from "node:test";
import assert from "node:assert/strict";
import { prepareApplicationSubmission } from "../src/applications/submission-contract.mjs";

const fingerprint = "hmac-sha256:v1:" + "a".repeat(64);
const context = { tambonId: "tambon-01", authorizedFundIds: ["F1", "F2"] };
const active = ["F1", "F2", "F3"];
const data = { funds: ["F1", "F2"], name: "Synthetic Applicant" };

test("maps local pending to the database submitted vocabulary", () => {
  const result = prepareApplicationSubmission({
    applicantData: data, localStatus: "pending", identityFingerprint: fingerprint,
    callerContext: context, activeFundIds: active,
  });
  assert.equal(result.ok, true);
  assert.equal(result.value.status, "submitted");
  assert.deepEqual(result.value.fundIds, ["F1", "F2"]);
  assert.equal(result.value.tambonId, "tambon-01");
});

test("allows an explicit draft without elevating client privileges", () => {
  const result = prepareApplicationSubmission({
    applicantData: { funds: ["F1"] }, localStatus: "draft",
    identityFingerprint: fingerprint, callerContext: context, activeFundIds: active,
  });
  assert.equal(result.value.status, "draft");
});

test("rejects decision statuses supplied by the browser", () => {
  for (const localStatus of ["approved", "rejected", "under_review", "cancelled"]) {
    const result = prepareApplicationSubmission({
      applicantData: { funds: ["F1"] }, localStatus, identityFingerprint: fingerprint,
      callerContext: context, activeFundIds: active,
    });
    assert.equal(result.ok, false);
    assert.equal(result.error.code, "INVALID_CLIENT_STATUS");
  }
});

test("rejects raw ID, unkeyed hash, and malformed fingerprint", () => {
  for (const identityFingerprint of ["1234567890123", "a".repeat(64), "hmac-sha256:v1:xyz"]) {
    const result = prepareApplicationSubmission({
      applicantData: { funds: ["F1"] }, localStatus: "pending", identityFingerprint,
      callerContext: context, activeFundIds: active,
    });
    assert.equal(result.error.code, "INVALID_IDENTITY_FINGERPRINT");
  }
});

test("rejects duplicate, unknown, inactive, and unauthorized funds", () => {
  const base = { localStatus: "pending", identityFingerprint: fingerprint,
    callerContext: context, activeFundIds: active };
  assert.equal(prepareApplicationSubmission({ ...base, applicantData: { funds: ["F1", "F1"] } }).error.code,
    "DUPLICATE_FUND_SELECTION");
  assert.equal(prepareApplicationSubmission({ ...base, applicantData: { funds: ["F9"] } }).error.code,
    "INACTIVE_OR_UNKNOWN_FUND");
  assert.equal(prepareApplicationSubmission({ ...base, applicantData: { funds: ["F3"] } }).error.code,
    "FUND_FORBIDDEN");
});

test("rejects missing trusted context and malformed fund selections", () => {
  assert.equal(prepareApplicationSubmission({
    applicantData: { funds: ["F1"] }, localStatus: "pending",
    identityFingerprint: fingerprint, callerContext: null, activeFundIds: active,
  }).error.code, "INVALID_CALLER_CONTEXT");
  assert.equal(prepareApplicationSubmission({
    applicantData: { funds: [] }, localStatus: "pending",
    identityFingerprint: fingerprint, callerContext: context, activeFundIds: active,
  }).error.code, "INVALID_REQUESTED_FUNDS");
});

test("does not mutate the supplied applicant data", () => {
  const input = structuredClone(data);
  prepareApplicationSubmission({
    applicantData: input, localStatus: "pending", identityFingerprint: fingerprint,
    callerContext: context, activeFundIds: active,
  });
  assert.deepEqual(input, data);
});

console.log("V100.51 application submission contract: PASS (synthetic data only)");
