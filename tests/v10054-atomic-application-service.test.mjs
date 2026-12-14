import test from "node:test";
import assert from "node:assert/strict";
import { submitApplicationWithPolicy } from "../src/applications/application-submission-service.mjs";
import { createIdentityFingerprint } from "../src/applications/identity-fingerprint.mjs";

const secret = "synthetic-test-secret-for-atomic-submit-32-bytes";
const statuses = ["submitted", "under_review", "approved"];
const funds = [
  { id: "F1", is_active: true },
  { id: "F2", is_active: true },
  { id: "F3", is_active: false },
];
const profile = {
  is_active: true,
  app_role: "registrar",
  tambon_id: "T1",
  permission_overrides: {},
};

function makeRepository(initial = []) {
  let committedRecords = initial.map((record) => ({ ...record, fundIds: [...record.fundIds] }));
  let committedPrivateIdentityIndex = new Map(initial.map((record) => [
    record.id, { identityFingerprint: record.identityFingerprint },
  ]));
  const locks = new Map();
  let nextId = 1;

  async function withLock(key, callback) {
    const previous = locks.get(key) ?? Promise.resolve();
    let release;
    const current = new Promise((resolve) => { release = resolve; });
    const tail = previous.then(() => current);
    locks.set(key, tail);
    await previous;
    try {
      return await callback();
    } finally {
      release();
      if (locks.get(key) === tail) locks.delete(key);
    }
  }

  return {
    get records() { return committedRecords; },
    get privateIdentityIndex() { return committedPrivateIdentityIndex; },
    async withIdentityTransaction(fingerprint, callback) {
      return withLock(fingerprint, async () => {
        // A transaction publishes staged state only after the callback succeeds.
        const stagedRecords = committedRecords.map((record) => ({
          ...record,
          fundIds: [...record.fundIds],
        }));
        const stagedPrivateIdentityIndex = new Map(committedPrivateIdentityIndex);
        const transaction = {
          async findApplicationsByIdentity({ identityFingerprint }) {
            return stagedRecords
              .filter((record) => stagedPrivateIdentityIndex.get(record.id)?.identityFingerprint === identityFingerprint)
              .map((record) => ({
                ...record,
                fundIds: [...record.fundIds],
                identityFingerprint: stagedPrivateIdentityIndex.get(record.id).identityFingerprint,
              }));
          },
          async encryptAndStoreIdentity({ applicationId, identityPayload, identityFingerprint }) {
            assert.equal(typeof applicationId, "string");
            assert.equal(typeof identityPayload, "object");
            stagedPrivateIdentityIndex.set(applicationId, { identityFingerprint });
          },
          async insertApplication(value) {
            const record = { id: "SYN-" + nextId++, ...value };
            stagedRecords.push(record);
            return { id: record.id, status: record.status, fundIds: [...record.fundIds] };
          },
        };
        const result = await callback(transaction);
        committedRecords = stagedRecords;
        committedPrivateIdentityIndex = stagedPrivateIdentityIndex;
        return result;
      });
    },
  };
}

function request(overrides = {}) {
  return {
    applicantData: { funds: ["F1"], applicantName: "Synthetic Person" },
    localStatus: "pending",
    nationalId: "0000000000000",
    hmacSecret: secret,
    hmacKeyVersion: 1,
    profile,
    targetTambonId: "T1",
    activeTambonIds: ["T1", "T2"],
    fundCatalog: funds,
    configuredAuthorizedFundIds: ["F1", "F2"],
    activeStatuses: statuses,
    ...overrides,
  };
}

test("creates a submitted application through the staged transaction adapter", async () => {
  const repository = makeRepository();
  const result = await submitApplicationWithPolicy({ ...request(), repository });
  assert.equal(result.ok, true);
  assert.equal(result.record.status, "submitted");
  assert.deepEqual(result.record.fundIds, ["F1"]);
  assert.equal(repository.records.length, 1);
});

test("blocks an active same-fund duplicate without inserting", async () => {
  const fingerprint = await createIdentityFingerprint({
    nationalId: "0000000000000", secret, keyVersion: 1,
  });
  const repository = makeRepository([{
    id: "EXISTING",
    identityFingerprint: fingerprint,
    status: "submitted",
    fundIds: ["F1"],
  }]);
  const result = await submitApplicationWithPolicy({ ...request(), repository });
  assert.equal(result.ok, false);
  assert.equal(result.error.code, "SAME_FUND_DUPLICATE");
  assert.equal(repository.records.length, 1);
});

test("allows another fund and returns a cross-fund warning", async () => {
  const fingerprint = await createIdentityFingerprint({
    nationalId: "0000000000000", secret, keyVersion: 1,
  });
  const repository = makeRepository([{
    id: "EXISTING",
    identityFingerprint: fingerprint,
    status: "submitted",
    fundIds: ["F2"],
  }]);
  const result = await submitApplicationWithPolicy({
    ...request({ applicantData: { funds: ["F1"] } }),
    repository,
  });
  assert.equal(result.ok, true);
  assert.equal(result.duplicateWarnings.length, 1);
  assert.equal(result.duplicateWarnings[0].matchedFundIds[0], "F2");
});

test("serializes concurrent same-identity submissions and commits only one", async () => {
  const repository = makeRepository();
  const [first, second] = await Promise.all([
    submitApplicationWithPolicy({ ...request(), repository }),
    submitApplicationWithPolicy({ ...request(), repository }),
  ]);
  assert.equal([first, second].filter((result) => result.ok).length, 1);
  assert.equal([first, second].filter((result) => result.error?.code === "SAME_FUND_DUPLICATE").length, 1);
  assert.equal(repository.records.length, 1);
});

test("fails closed when active status policy or transaction adapter is missing", async () => {
  assert.equal((await submitApplicationWithPolicy(request())).error.code, "ATOMIC_REPOSITORY_REQUIRED");
  const repository = makeRepository();
  assert.equal((await submitApplicationWithPolicy({
    ...request({ activeStatuses: [] }), repository,
  })).error.code, "ACTIVE_STATUS_POLICY_REQUIRED");
});

test("rejects unauthorized fund selection before entering the transaction", async () => {
  let entered = false;
  const repository = {
    async withIdentityTransaction() {
      entered = true;
      throw new Error("must not be called");
    },
  };
  const result = await submitApplicationWithPolicy({
    ...request({ applicantData: { funds: ["F3"] } }),
    repository,
  });
  assert.equal(result.ok, false);
  assert.equal(result.error.code, "INACTIVE_OR_UNKNOWN_FUND");
  assert.equal(entered, false);
});

test("does not return or persist the raw national ID", async () => {
  const repository = makeRepository();
  const result = await submitApplicationWithPolicy({ ...request(), repository });
  assert.equal(result.ok, true);
  assert.equal(JSON.stringify(result).includes("0000000000000"), false);
  assert.equal(JSON.stringify(repository.records).includes("0000000000000"), false);
});
