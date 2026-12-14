import test from "node:test";
import assert from "node:assert/strict";
import { submitApplicationWithPolicy } from "../src/applications/application-submission-service.mjs";

const request = {
  applicantData: { funds: ["CENTRAL"], applicantName: "Synthetic Applicant" },
  localStatus: "pending",
  nationalId: "1111111111111",
  hmacSecret: "synthetic-v10063-hmac-secret-for-tests",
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
  activeStatuses: ["submitted", "under_review", "approved"],
};

function repository(overrides = {}) {
  const calls = [];
  return {
    calls,
    async withIdentityTransaction(_fingerprint, callback) {
      return callback({
        async findApplicationsByIdentity() {
          calls.push("find");
          return [];
        },
        async insertApplication(payload) {
          calls.push("insert");
          assert.equal(Object.hasOwn(payload, "identityFingerprint"), false);
          return {
            id: "SYN-63",
            status: "submitted",
            fundIds: ["CENTRAL"],
            identityFingerprint: "PRIVATE-FINGERPRINT-MUST-NOT-LEAK",
            identityVaultRef: "PRIVATE-VAULT-REF-MUST-NOT-LEAK",
            encryptedEnvelope: "CIPHERTEXT-MUST-NOT-LEAK",
            nationalId: "1111111111111",
            internalAuditColumn: "INTERNAL-ONLY",
          };
        },
        async encryptAndStoreIdentity() {
          calls.push("vault");
        },
        ...overrides,
      });
    },
  };
}

test("V100.63 returns only the public application response allowlist", async () => {
  const repo = repository();
  const result = await submitApplicationWithPolicy({ ...request, repository: repo });
  assert.equal(result.ok, true);
  assert.deepEqual(result.record, {
    id: "SYN-63",
    status: "submitted",
    fundIds: ["CENTRAL"],
  });
  const serialized = JSON.stringify(result);
  for (const privateValue of [
    "PRIVATE-FINGERPRINT-MUST-NOT-LEAK",
    "PRIVATE-VAULT-REF-MUST-NOT-LEAK",
    "CIPHERTEXT-MUST-NOT-LEAK",
    "1111111111111",
    "INTERNAL-ONLY",
  ]) {
    assert.equal(serialized.includes(privateValue), false);
  }
  assert.deepEqual(repo.calls, ["find", "insert", "vault"]);
});

test("V100.63 fails closed before any write when private-vault adapter is missing", async () => {
  let inserted = false;
  const repo = repository({
    encryptAndStoreIdentity: undefined,
    async insertApplication() {
      inserted = true;
      throw new Error("must not insert");
    },
  });
  const result = await submitApplicationWithPolicy({ ...request, repository: repo });
  assert.equal(result.ok, false);
  assert.equal(result.error.code, "ATOMIC_SUBMISSION_FAILED");
  assert.equal(inserted, false);
  assert.deepEqual(repo.calls, []);
});

test("V100.63 does not attempt private persistence when public insert fails", async () => {
  let vaultCalled = false;
  const repo = repository({
    async insertApplication() {
      throw new Error("synthetic public insert failure");
    },
    async encryptAndStoreIdentity() {
      vaultCalled = true;
    },
  });
  const result = await submitApplicationWithPolicy({ ...request, repository: repo });
  assert.equal(result.ok, false);
  assert.equal(result.error.code, "ATOMIC_SUBMISSION_FAILED");
  assert.equal(vaultCalled, false);
  assert.deepEqual(repo.calls, ["find"]);
});
