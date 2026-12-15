import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const c = JSON.parse(await readFile(
  new URL("./fixtures/v10093-enrollment-pathway-inventory.json", import.meta.url),
  "utf8",
));

test("V100.93 remains a read-only source inventory", () => {
  assert.equal(c.scope, "read-only-source-inventory");
  assert.equal(c.productionChanged, false);
  assert.equal(c.supabaseMutations, false);
  assert.equal(c.secretsChanged, false);
  assert.equal(c.memberRowsRead, false);
  assert.equal(c.paymentRowsRead, false);
});

test("application intake currently persists applicant state locally", () => {
  assert.equal(c.frontend.ocrRunsInBrowser, true);
  assert.equal(c.frontend.ocrOutputField, "idc");
  assert.equal(c.frontend.saveAppStoresApplicantDataObject, true);
  assert.equal(c.frontend.saveAppPersistsWholeStateToLocalStorage, true);
  assert.equal(c.frontend.applicationSubmitUsesLocalState, true);
  assert.equal(c.frontend.applicationSubmitCallsV70Sync, false);
  assert.equal(c.frontend.fullIdCardMayPersistInBrowserStorage, true);
});

test("general member sync remains closed to full ID-card material", () => {
  assert.ok(!c.frontend.v70SyncAllowedEntities.includes("application"));
  assert.equal(c.frontend.applicationAllowedByClientSync, false);
  assert.deepEqual(c.frontend.memberAdapterSelects, ["id_card_last4"]);
  assert.equal(c.frontend.memberAdapterSelectsHash, false);
  assert.equal(c.frontend.memberAdapterSelectsCiphertext, false);
});

test("application sync currently imports full applicant_data JSONB into browser state", () => {
  assert.equal(c.frontend.applicationProjectionSelectsApplicantData, true);
  assert.equal(c.frontend.applicationDataMappedIntoBrowserState, true);
  assert.equal(c.frontend.applicationDataProjectionIsFieldLimited, false);
});

test("member portal login is not an enrollment writer", () => {
  assert.equal(c.backend.memberPortal.purpose, "member-login");
  assert.equal(c.backend.memberPortal.acceptsFullIdCardForLogin, true);
  assert.equal(c.backend.memberPortal.hashAlgorithm, "SHA-256");
  assert.equal(c.backend.memberPortal.hashComputedServerSide, true);
  assert.deepEqual(c.backend.memberPortal.reads, ["v67_members.id_card_hash"]);
  assert.equal(c.backend.memberPortal.isEnrollmentWriter, false);
});

test("v70-sync does not accept full ID-card hash or ciphertext", () => {
  assert.equal(c.backend.v70Sync.applicationMappingPresent, true);
  assert.ok(c.backend.v70Sync.memberInsertAllowlist.includes("id_card_last4"));
  assert.ok(!c.backend.v70Sync.memberInsertAllowlist.includes("id_card_hash"));
  assert.ok(!c.backend.v70Sync.memberInsertAllowlist.includes("id_card_ciphertext"));
  assert.ok(!c.backend.v70Sync.memberUpdateAllowlist.includes("id_card_hash"));
  assert.ok(!c.backend.v70Sync.memberUpdateAllowlist.includes("id_card_ciphertext"));
  assert.equal(c.backend.v70Sync.acceptsIdCardHash, false);
  assert.equal(c.backend.v70Sync.acceptsIdCardCiphertext, false);
  assert.equal(c.backend.v70Sync.isEnrollmentWriter, false);
});

test("do not backfill or deploy HMAC until enrollment and browser retention are addressed", () => {
  assert.equal(c.migrationReadiness.safeToBackfillHmac, false);
  assert.equal(c.migrationReadiness.enrollmentEndpointExistsInInspectedPaths, false);
  assert.equal(c.migrationReadiness.ciphertextKeyHandlingVerified, false);
  assert.equal(c.migrationReadiness.needsBrowserRetentionDesign, true);
  assert.equal(c.migrationReadiness.needsServerSideEnrollmentDesign, true);
  assert.equal(c.migrationReadiness.needsExternalWriterConfirmation, true);
  assert.ok(c.requiredGates.includes("test with synthetic data"));
  assert.ok(c.requiredGates.includes("explicit approval for live secrets, schema, or Edge Function changes"));
});
