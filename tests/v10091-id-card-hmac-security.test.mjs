import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const contract = JSON.parse(await readFile(
  new URL("./fixtures/v10091-id-card-hmac-security.json", import.meta.url),
  "utf8",
));

test("V100.91 remains a read-only proposal with no production or Supabase writes", () => {
  assert.equal(contract.scope, "read-only-source-review-and-design");
  assert.equal(contract.productionAllowed, false);
  assert.equal(contract.supabaseMutationsAllowed, false);
  assert.equal(contract.secretsChanged, false);
  assert.equal(contract.memberRowsRead, false);
  assert.equal(contract.paymentRowsRead, false);
});

test("legacy SHA-256 field and unique index remain intact during transition", () => {
  assert.equal(contract.observed.legacyAlgorithm, "SHA-256");
  assert.equal(contract.observed.legacyLookupColumn, "v67_members.id_card_hash");
  assert.equal(contract.observed.legacyColumnNullable, true);
  assert.equal(contract.observed.legacyUniqueIndex, "v67_members_id_card_hash_key");
  assert.equal(contract.proposal.keepLegacyColumnDuringTransition, true);
});

test("HMAC proposal uses a server-only versioned key and separate columns", () => {
  assert.equal(contract.proposal.algorithm, "HMAC-SHA-256");
  assert.equal(contract.proposal.serverOnlyKey, true);
  assert.equal(contract.proposal.keyVersionRequired, true);
  assert.equal(contract.proposal.newHashColumn, "id_card_hash_hmac");
  assert.equal(contract.proposal.newKeyVersionColumn, "id_card_hash_key_version");
});

test("legacy fallback remains available and rehash occurs only after PIN verification", () => {
  assert.deepEqual(contract.proposal.lookupOrder, ["hmac", "legacy-sha256"]);
  assert.equal(contract.proposal.rehashOnlyAfterPinVerified, true);
});

test("session token hashing is explicitly excluded from the ID-card migration", () => {
  assert.equal(contract.observed.sessionTokenUsesSameSha256Helper, true);
  assert.equal(contract.proposal.sessionTokenHashBehaviorUnchanged, true);
});

test("implementation is blocked until all writers and release gates are verified", () => {
  assert.equal(contract.observed.allHashWritersLocated, false);
  assert.ok(contract.releaseGates.includes("locate all readers and writers"));
  assert.ok(contract.releaseGates.includes("set server-only secret with explicit approval"));
  assert.ok(contract.releaseGates.includes("test legacy login, HMAC login, duplicate handling, concurrency, rollback, and key rotation"));
});

test("no real personal or payment data is part of this contract", () => {
  assert.equal(contract.memberRowsRead, false);
  assert.equal(contract.paymentRowsRead, false);
  assert.equal(contract.proposal.noSensitiveValuesInLogs, true);
});