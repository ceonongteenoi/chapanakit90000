import test from "node:test";
import assert from "node:assert/strict";
import { submitApplicationWithPolicy } from "../src/applications/application-submission-service.mjs";
import { createIdentityFingerprint } from "../src/applications/identity-fingerprint.mjs";

const nationalId = "2222222222222";
const secret = "synthetic-v10064-secret-for-tests";
const activeStatuses = ["submitted", "under_review", "approved"];
const baseRequest = {
  applicantData: { funds: ["CENTRAL"], applicantName: "Synthetic Applicant" },
  localStatus: "pending",
  nationalId,
  hmacSecret: secret,
  hmacKeyVersion: 1,
  profile: {
    is_active: true,
    app_role: "registrar",
    tambon_id: "T1",
    permission_overrides: {},
  },
  targetTambonId: "T1",
  activeTambonIds: ["T1"],
  fundCatalog: [{ id: "CENTRAL", is_active: true }],
  configuredAuthorizedFundIds: ["CENTRAL"],
  activeStatuses,
};

async function makeRepository(status, fundIds = ["CENTRAL"]) {
  const identityFingerprint = await createIdentityFingerprint({
    nationalId, secret, keyVersion: 1,
  });
  const calls = [];
  return {
    calls,
    async withIdentityTransaction(_fingerprint, callback) {
      return callback({
        async findApplicationsByIdentity(args) {
          calls.push({ method: "findApplicationsByIdentity", args });
          return [{
            reference: "SYN-EXISTING",
            identityFingerprint,
            status,
            fundIds,
          }];
        },
        async insertApplication() {
          calls.push({ method: "insertApplication" });
          return { id: "SYN-NEW" };
        },
        async encryptAndStoreIdentity() {
          calls.push({ method: "encryptAndStoreIdentity" });
        },
      });
    },
  };
}

test("V100.64 identity-wide lookup blocks an unknown same-fund status before writes", async () => {
  const repository = await makeRepository("legacy_review_state");
  const result = await submitApplicationWithPolicy({ ...baseRequest, repository });
  assert.equal(result.ok, false);
  assert.equal(result.error.code, "SAME_FUND_DUPLICATE");
  assert.deepEqual(repository.calls, [{
    method: "findApplicationsByIdentity",
    args: { identityFingerprint: await createIdentityFingerprint({
      nationalId, secret, keyVersion: 1,
    }) },
  }]);
});

test("V100.64 permits reapplication after an explicitly allowed rejected status", async () => {
  const repository = await makeRepository("rejected");
  const result = await submitApplicationWithPolicy({ ...baseRequest, repository });
  assert.equal(result.ok, true);
  assert.deepEqual(repository.calls.map((call) => call.method), [
    "findApplicationsByIdentity",
    "insertApplication",
    "encryptAndStoreIdentity",
  ]);
});

test("V100.64 unknown status in another fund warns without blocking", async () => {
  const repository = await makeRepository("legacy_review_state", ["LAD_BUA_KHAO"]);
  const result = await submitApplicationWithPolicy({ ...baseRequest, repository });
  assert.equal(result.ok, true);
  assert.equal(result.duplicateWarnings.length, 1);
  assert.deepEqual(repository.calls.map((call) => call.method), [
    "findApplicationsByIdentity",
    "insertApplication",
    "encryptAndStoreIdentity",
  ]);
});
