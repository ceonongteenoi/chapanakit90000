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
      beneficiaries: [{ name: "Synthetic Beneficiary" }],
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

function makeRepository({ encryption = true, failVault = false, existing = [] } = {}) {
  const events = [];
  let committedApplications = existing.map(({ identityFingerprint, ...record }) => ({
    ...record,
    fundIds: [...record.fundIds],
  }));
  let committedPrivateIndex = new Map(existing.map((record) => [
    record.id, { identityFingerprint: record.identityFingerprint },
  ]));
  let inserted = null;
  let encrypted = null;
  const repository = {
    async withIdentityTransaction(_fingerprint, callback) {
      const stagedApplications = committedApplications.map((record) => ({
        ...record,
        fundIds: [...record.fundIds],
      }));
      const stagedPrivateIndex = new Map(committedPrivateIndex);
      const transaction = {
        async findApplicationsByIdentity({ identityFingerprint }) {
          events.push("find");
          return stagedApplications
            .filter((record) => stagedPrivateIndex.get(record.id)?.identityFingerprint === identityFingerprint)
            .map((record) => ({
              ...record,
              identityFingerprint: stagedPrivateIndex.get(record.id).identityFingerprint,
            }));
        },
        ...(encryption ? {
          async encryptAndStoreIdentity(payload) {
            events.push("encrypt");
            encrypted = payload;
            if (failVault) throw new Error("synthetic vault failure");
            stagedPrivateIndex.set(payload.applicationId, {
              identityFingerprint: payload.identityFingerprint,
            });
          },
        } : {}),
        async insertApplication(payload) {
          events.push("insert");
          inserted = payload;
          const record = {
            id: "synthetic-application-1",
            status: payload.status,
            fundIds: [...payload.fundIds],
          };
          stagedApplications.push(record);
          return {
            ...record,
            identityVaultRef: "PRIVATE-VAULT-REF-MUST-NOT-LEAK",
            internalColumn: "INTERNAL-ONLY",
          };
        },
      };
      const result = await callback(transaction);
      committedApplications = stagedApplications;
      committedPrivateIndex = stagedPrivateIndex;
      return result;
    },
  };
  return {
    repository,
    events,
    get inserted() { return inserted; },
    get encrypted() { return encrypted; },
    get applications() { return committedApplications; },
    get privateIndex() { return committedPrivateIndex; },
  };
}

test("V100.59 keeps applicant and beneficiary IDs in the private vault transaction", async () => {
  const fake = makeRepository();
  const result = await submitApplicationWithPolicy(request(fake.repository));
  assert.equal(result.ok, true);
  assert.deepEqual(fake.events, ["find", "insert", "encrypt"]);
  assert.equal(fake.encrypted.identityPayload.applicantId, nationalId);
  assert.equal(fake.encrypted.identityPayload.beneficiaries[0].nationalId, null);
  assert.equal("privateIdentityPayload" in fake.inserted, false);
  assert.equal(JSON.stringify(fake.inserted).includes(nationalId), false);
  assert.equal(JSON.stringify(result).includes(nationalId), false);
  assert.equal(JSON.stringify(result).includes("PRIVATE-VAULT-REF-MUST-NOT-LEAK"), false);
  assert.equal(JSON.stringify(result).includes("INTERNAL-ONLY"), false);
  assert.equal(fake.applications.length, 1);
  assert.equal(fake.privateIndex.size, 1);
});

test("V100.59 fails closed when the encryption adapter is missing before any write", async () => {
  const fake = makeRepository({ encryption: false });
  const result = await submitApplicationWithPolicy(request(fake.repository));
  assert.equal(result.ok, false);
  assert.equal(result.error.code, "ATOMIC_SUBMISSION_FAILED");
  assert.deepEqual(fake.events, []);
  assert.equal(fake.applications.length, 0);
});

test("V100.59 does not encrypt or insert when an active same-fund duplicate exists", async () => {
  const fingerprint = await createIdentityFingerprint({
    nationalId,
    secret,
    keyVersion: 1,
  });
  const fake = makeRepository({
    existing: [{
      id: "SYN-EXISTING",
      identityFingerprint: fingerprint,
      status: "approved",
      fundIds: ["CENTRAL"],
    }],
  });
  const result = await submitApplicationWithPolicy(request(fake.repository));
  assert.equal(result.ok, false);
  assert.equal(result.error.code, "SAME_FUND_DUPLICATE");
  assert.deepEqual(fake.events, ["find"]);
  assert.equal(fake.applications.length, 1);
});

test("V100.59 rolls back the staged public application when private vault persistence fails", async () => {
  const fake = makeRepository({ failVault: true });
  const result = await submitApplicationWithPolicy(request(fake.repository));
  assert.equal(result.ok, false);
  assert.equal(result.error.code, "ATOMIC_SUBMISSION_FAILED");
  assert.deepEqual(fake.events, ["find", "insert", "encrypt"]);
  assert.equal(fake.applications.length, 0);
  assert.equal(fake.privateIndex.size, 0);
});
