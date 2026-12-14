import test from "node:test";
import assert from "node:assert/strict";
import { submitApplicationAtomically } from "../src/applications/submit-application-atomically.mjs";

const fingerprint = "hmac-sha256:v1:" + "c".repeat(64);
const otherFingerprint = "hmac-sha256:v1:" + "d".repeat(64);
const activeStatuses = ["pending", "approved", "under_review"];

function createMemoryRepository(seed = []) {
  const records = [...seed];
  const tails = new Map();
  let nextId = 1;

  return {
    records,
    async withIdentityLock(key, callback) {
      const previous = tails.get(key) ?? Promise.resolve();
      let release;
      const current = new Promise(resolve => { release = resolve; });
      const tail = previous.then(() => current);
      tails.set(key, tail);
      await previous;
      try {
        return await callback({
          async findActiveApplicationsByFingerprint(fp, statuses) {
            return records.filter(row => row.identityFingerprint === fp && statuses.includes(row.status));
          },
          async createApplication({ application, identityFingerprint, fundIds }) {
            const record = {
              reference: "ATOMIC-" + nextId++,
              application,
              identityFingerprint,
              fundIds,
              status: "pending",
            };
            records.push(record);
            return record;
          },
        });
      } finally {
        release();
        if (tails.get(key) === tail) tails.delete(key);
      }
    },
  };
}

test("creates a first application inside the identity transaction", async () => {
  const repository = createMemoryRepository();
  const result = await submitApplicationAtomically({
    repository,
    identityFingerprint: fingerprint,
    candidateFundIds: ["fund-A"],
    activeStatuses,
    application: { applicantName: "Synthetic Applicant" },
  });
  assert.equal(result.created, true);
  assert.equal(result.blocked, false);
  assert.equal(repository.records.length, 1);
  assert.equal(repository.records[0].fundIds[0], "fund-A");
  assert.doesNotMatch(JSON.stringify(result), /hmac-sha256|Synthetic Applicant/);
});

test("blocks a same-fund duplicate and does not insert", async () => {
  const repository = createMemoryRepository([
    { reference: "EXIST-1", identityFingerprint: fingerprint, fundIds: ["fund-A"], status: "approved" },
  ]);
  const result = await submitApplicationAtomically({
    repository,
    identityFingerprint: fingerprint,
    candidateFundIds: ["fund-A"],
    activeStatuses,
    application: { applicantName: "Synthetic Applicant" },
  });
  assert.equal(result.created, false);
  assert.equal(result.blocked, true);
  assert.equal(repository.records.length, 1);
});

test("allows another fund and returns a warning", async () => {
  const repository = createMemoryRepository([
    { reference: "EXIST-2", identityFingerprint: fingerprint, fundIds: ["fund-B"], status: "approved" },
  ]);
  const result = await submitApplicationAtomically({
    repository,
    identityFingerprint: fingerprint,
    candidateFundIds: ["fund-A"],
    activeStatuses,
    application: { applicantName: "Synthetic Applicant" },
  });
  assert.equal(result.created, true);
  assert.equal(result.warnings.length, 1);
  assert.equal(repository.records.length, 2);
});

test("serializes simultaneous same-identity submissions so only one is created", async () => {
  const repository = createMemoryRepository();
  const submit = () => submitApplicationAtomically({
    repository,
    identityFingerprint: fingerprint,
    candidateFundIds: ["fund-A"],
    activeStatuses,
    application: { source: "concurrency-test" },
  });

  const results = await Promise.all([submit(), submit(), submit(), submit()]);
  assert.equal(results.filter(result => result.created).length, 1);
  assert.equal(results.filter(result => result.blocked).length, 3);
  assert.equal(repository.records.length, 1);
});

test("does not block a different identity using the same fund", async () => {
  const repository = createMemoryRepository([
    { reference: "EXIST-3", identityFingerprint: otherFingerprint, fundIds: ["fund-A"], status: "approved" },
  ]);
  const result = await submitApplicationAtomically({
    repository,
    identityFingerprint: fingerprint,
    candidateFundIds: ["fund-A"],
    activeStatuses,
    application: { source: "isolated-identity-test" },
  });
  assert.equal(result.created, true);
});

test("requires the transaction lock adapter", async () => {
  await assert.rejects(
    submitApplicationAtomically({
      repository: {},
      identityFingerprint: fingerprint,
      candidateFundIds: ["fund-A"],
      activeStatuses,
      application: {},
    }),
    /withIdentityLock/,
  );
});

console.log("V100.47 atomic application tests: PASS");
