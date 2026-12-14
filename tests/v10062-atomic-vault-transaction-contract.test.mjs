import test from "node:test";
import assert from "node:assert/strict";
import { submitApplicationWithPolicy } from "../src/applications/application-submission-service.mjs";
import { createIdentityFingerprint } from "../src/applications/identity-fingerprint.mjs";

const secret = "synthetic-v10062-hmac-secret-for-tests";
const nationalId = "1111111111111";
const activeStatuses = ["submitted", "under_review", "approved"];
const profile = {
  is_active: true,
  app_role: "registrar",
  tambon_id: "T1",
  permission_overrides: {},
};
const fundCatalog = [{ id: "CENTRAL", is_active: true }];

function makeTransactionalRepository({ failVault = false, existing = [] } = {}) {
  let committedApplications = existing.map((item) => ({ ...item, fundIds: [...item.fundIds] }));
  let committedPrivateIndex = new Map(existing.map((item) => [
    item.id, { identityFingerprint: item.identityFingerprint },
  ]));
  const trace = [];
  let nextId = 1;
  const locks = new Map();

  async function withIdentityLock(key, callback) {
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
    trace,
    get applications() { return committedApplications; },
    get privateIndex() { return committedPrivateIndex; },
    async withIdentityTransaction(fingerprint, callback) {
      return withIdentityLock(fingerprint, async () => {
        // Staged copies model a single transaction: publish only after callback success.
        const stagedApplications = committedApplications.map((item) => ({ ...item, fundIds: [...item.fundIds] }));
        const stagedPrivateIndex = new Map(committedPrivateIndex);
        const tx = {
          async findApplicationsByIdentity({ identityFingerprint }) {
            trace.push("find-identity");
            return stagedApplications
              .filter((item) => stagedPrivateIndex.get(item.id)?.identityFingerprint === identityFingerprint)
              .map((item) => ({
                ...item,
                identityFingerprint: stagedPrivateIndex.get(item.id).identityFingerprint,
              }));
          },
          async insertApplication(publicPayload) {
            trace.push("insert-public");
            assert.equal(Object.hasOwn(publicPayload, "identityFingerprint"), false);
            assert.equal(Object.hasOwn(publicPayload, "identityVaultRef"), false);
            const record = {
              id: "SYN-" + nextId++,
              status: publicPayload.status,
              fundIds: [...publicPayload.fundIds],
            };
            stagedApplications.push(record);
            return record;
          },
          async encryptAndStoreIdentity({ applicationId, identityPayload, identityFingerprint }) {
            trace.push("store-private-vault");
            assert.equal(typeof applicationId, "string");
            assert.equal(typeof identityPayload.applicantId, "string");
            assert.equal(typeof identityFingerprint, "string");
            if (failVault) throw new Error("synthetic vault failure");
            stagedPrivateIndex.set(applicationId, { identityFingerprint });
          },
        };
        const result = await callback(tx);
        committedApplications = stagedApplications;
        committedPrivateIndex = stagedPrivateIndex;
        return result;
      });
    },
  };
}

function request(overrides = {}) {
  return {
    applicantData: { funds: ["CENTRAL"], applicantName: "Synthetic Applicant" },
    localStatus: "pending",
    nationalId,
    hmacSecret: secret,
    hmacKeyVersion: 1,
    profile,
    targetTambonId: "T1",
    activeTambonIds: ["T1"],
    fundCatalog,
    configuredAuthorizedFundIds: ["CENTRAL"],
    activeStatuses,
    ...overrides,
  };
}

test("V100.62 stores public application and private identity index separately in one transaction", async () => {
  const repository = makeTransactionalRepository();
  const result = await submitApplicationWithPolicy({ ...request(), repository });
  assert.equal(result.ok, true);
  assert.deepEqual(repository.trace, ["find-identity", "insert-public", "store-private-vault"]);
  assert.equal(repository.applications.length, 1);
  assert.equal(repository.privateIndex.size, 1);
  assert.equal(JSON.stringify(repository.applications).includes(nationalId), false);
  assert.equal(JSON.stringify(repository.applications).includes("hmac-sha256:"), false);
  assert.equal(JSON.stringify(result).includes(nationalId), false);
});

test("V100.62 rolls back the public application when private vault persistence fails", async () => {
  const repository = makeTransactionalRepository({ failVault: true });
  const result = await submitApplicationWithPolicy({ ...request(), repository });
  assert.equal(result.ok, false);
  assert.equal(result.error.code, "ATOMIC_SUBMISSION_FAILED");
  assert.equal(repository.applications.length, 0);
  assert.equal(repository.privateIndex.size, 0);
  assert.deepEqual(repository.trace, ["find-identity", "insert-public", "store-private-vault"]);
});

test("V100.62 blocks active same-fund duplicates before either write", async () => {
  const fingerprint = await createIdentityFingerprint({
    nationalId, secret, keyVersion: 1,
  });
  const repository = makeTransactionalRepository({
    existing: [{
      id: "EXISTING",
      status: "submitted",
      fundIds: ["CENTRAL"],
      identityFingerprint: fingerprint,
    }],
  });
  const result = await submitApplicationWithPolicy({ ...request(), repository });
  assert.equal(result.ok, false);
  assert.equal(result.error.code, "SAME_FUND_DUPLICATE");
  assert.deepEqual(repository.trace, ["find-identity"]);
  assert.equal(repository.applications.length, 1);
  assert.equal(repository.privateIndex.size, 1);
});

test("V100.62 serializes concurrent same-identity submissions through vault commit", async () => {
  const repository = makeTransactionalRepository();
  const [first, second] = await Promise.all([
    submitApplicationWithPolicy({ ...request(), repository }),
    submitApplicationWithPolicy({ ...request(), repository }),
  ]);
  assert.equal([first, second].filter((item) => item.ok).length, 1);
  assert.equal([first, second].filter((item) => item.error?.code === "SAME_FUND_DUPLICATE").length, 1);
  assert.equal(repository.applications.length, 1);
  assert.equal(repository.privateIndex.size, 1);
});
