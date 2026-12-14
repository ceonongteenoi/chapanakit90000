import test from "node:test";
import assert from "node:assert/strict";
import { submitApplicationWithPolicy } from "../src/applications/application-submission-service.mjs";
import { createIdentityFingerprint } from "../src/applications/identity-fingerprint.mjs";

const secret = "synthetic-v10059-secret-with-more-than-32-bytes";
const nationalId = "1234567890123";
const statuses = ["submitted", "under_review", "approved"];
const funds = [{ id: "CENTRAL", is_active: true }];
const profile = {
  is_active: true,
  app_role: "admin",
  tambon_id: "T1",
  permission_overrides: {},
};

function request(repository, overrides = {}) {
  return {
    applicantData: {
      first: "Synthetic",
      last: "Applicant",
      funds: ["CENTRAL"],
      beneficiaries: [{ name: "Synthetic Beneficiary", idc: "9876543210987" }],
    },
    nationalId,
    localStatus: "submitted",
    hmacSecret: secret,
    hmacKeyVersion: 1,
    profile,
    targetTambonId: "T1",
    activeTambonIds: ["T1"],
    fundCatalog: funds,
    configuredAuthorizedFundIds: ["CENTRAL"],
    activeStatuses: statuses,
    repository,
    ...overrides,
  };
}

function makeRepository({ encryption = true, vaultRef = "vault-ref-synthetic", existing = [] } = {}) {
  const events = [];
  let inserted = null;
  let encrypted = null;
  const repository = {
    async withIdentityTransaction(_fingerprint, callback) {
      return callback({
        async findActiveApplications() {
          events.push("find");
          return existing;
        },
        ...(encryption ? {
          async encryptAndStoreIdentity(payload) {
            events.push("encrypt");
            encrypted = payload;
            return vaultRef;
          },
        } : {}),
        async insertApplication(payload) {
          events.push("insert");
          inserted = payload;
          return { id: "synthetic-application-1", status: payload.status, fundIds: payload.fundIds };
        },
      });
    },
  };
  return {
    repository,
    events,
    get inserted() { return inserted; },
    get encrypted() { return encrypted; },
  };
}

test("V100.59 encrypts applicant and beneficiary IDs before the public application insert", async () => {
  const fake = makeRepository();
  const result = await submitApplicationWithPolicy(request(fake.repository));
  assert.equal(result.ok, true);
  assert.deepEqual(fake.events, ["find", "encrypt", "insert"]);
  assert.equal(fake.encrypted.identityPayload.applicantId, nationalId);
  assert.equal(fake.encrypted.identityPayload.beneficiaries[0].nationalId, "9876543210987");
  assert.equal("privateIdentityPayload" in fake.inserted, false);
  assert.equal(JSON.stringify(fake.inserted).includes(nationalId), false);
  assert.equal(JSON.stringify(result).includes(nationalId), false);
  assert.equal(fake.inserted.identityVaultRef, "vault-ref-synthetic");
});

test("V100.59 fails closed when the encryption adapter is missing", async () => {
  const fake = makeRepository({ encryption: false });
  const result = await submitApplicationWithPolicy(request(fake.repository));
  assert.equal(result.ok, false);
  assert.equal(result.error.code, "ATOMIC_SUBMISSION_FAILED");
  assert.equal(fake.events.includes("insert"), false);
});

test("V100.59 does not encrypt or insert when an active same-fund duplicate exists", async () => {
  const fingerprint = await createIdentityFingerprint({
    nationalId,
    secret,
    keyVersion: 1,
  });
  const fake = makeRepository({
    existing: [{
      identityFingerprint: fingerprint,
      status: "approved",
      fundIds: ["CENTRAL"],
    }],
  });
  const result = await submitApplicationWithPolicy(request(fake.repository));
  assert.equal(result.ok, false);
  assert.equal(result.error.code, "SAME_FUND_DUPLICATE");
  assert.deepEqual(fake.events, ["find"]);
});

test("V100.59 rejects an empty identity-vault reference before insert", async () => {
  const fake = makeRepository({ vaultRef: " " });
  const result = await submitApplicationWithPolicy(request(fake.repository));
  assert.equal(result.ok, false);
  assert.equal(result.error.code, "ATOMIC_SUBMISSION_FAILED");
  assert.equal(fake.events.includes("insert"), false);
});
