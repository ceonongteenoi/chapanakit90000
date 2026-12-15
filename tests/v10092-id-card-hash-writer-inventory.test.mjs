import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const c = JSON.parse(await readFile(
  new URL("./fixtures/v10092-id-card-hash-writer-inventory.json", import.meta.url),
  "utf8",
));

test("V100.92 is strictly read-only", () => {
  assert.equal(c.scope, "read-only-source-and-metadata-inventory");
  assert.equal(c.productionChanged, false);
  assert.equal(c.supabaseMutations, false);
  assert.equal(c.secretsChanged, false);
  assert.equal(c.memberRowsRead, false);
  assert.equal(c.paymentRowsRead, false);
});

test("member portal is the only inspected ID-card hash reader", () => {
  assert.deepEqual(c.readers.memberPortal.reads, ["v67_members.id_card_hash"]);
  assert.equal(c.readers.memberPortal.legacyHash, "SHA-256");
  assert.equal(c.readers.memberPortal.checksPinAfterLookup, true);
  assert.equal(c.readers.frontend.computesHashInBrowser, false);
  assert.equal(c.readers.frontend.selectsHash, false);
  assert.equal(c.readers.frontend.selectsCiphertext, false);
});

test("other inspected Edge Functions do not read the ID-card hash", () => {
  assert.equal(c.readers.otherEdgeFunctions["admin-users"], false);
  assert.equal(c.readers.otherEdgeFunctions["v67-user-admin"], false);
  assert.equal(c.readers.otherEdgeFunctions["staff-admin"], false);
});

test("v70-sync member insert allowlist excludes hash and ciphertext", () => {
  const fields = c.writers.v70Sync.memberInsertAllowlist;
  assert.ok(fields.includes("id_card_last4"));
  assert.ok(!fields.includes("id_card_hash"));
  assert.ok(!fields.includes("id_card_ciphertext"));
  assert.equal(c.writers.v70Sync.writesHash, false);
  assert.equal(c.writers.v70Sync.writesCiphertext, false);
});

test("v70-sync member update allowlist excludes hash and ciphertext", () => {
  const fields = c.writers.v70Sync.memberUpdateAllowlist;
  assert.ok(fields.includes("id_card_last4"));
  assert.ok(!fields.includes("id_card_hash"));
  assert.ok(!fields.includes("id_card_ciphertext"));
  assert.equal(c.writers.v70Sync.rejectsFieldsOutsideAllowlist, true);
});

test("database triggers are generic audit and timestamp triggers only", () => {
  assert.deepEqual(c.writers.database.memberTriggers, [
    "v67_members_audit",
    "v67_members_touch_updated_at"
  ]);
  assert.equal(c.writers.database.hashSpecificFunctionFound, false);
  assert.equal(c.writers.database.auditStoresChangedFieldNames, true);
  assert.equal(c.writers.database.auditStoresHashValue, false);
});

test("do not backfill or deploy HMAC until enrollment and ciphertext handling are designed", () => {
  assert.equal(c.migrationReadiness.safeToBackfillNow, false);
  assert.equal(c.migrationReadiness.enrollmentWriterExistsInInspectedPaths, false);
  assert.equal(c.migrationReadiness.ciphertextKeyVerified, false);
  assert.equal(c.migrationReadiness.needsExternalWriterConfirmation, true);
  assert.equal(c.migrationReadiness.needsServerSideEnrollmentDesign, true);
  assert.ok(c.requiredGates.includes("test with synthetic data"));
  assert.ok(c.requiredGates.includes("explicit approval for live secret/schema/function changes"));
});