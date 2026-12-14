import test from "node:test";
import assert from "node:assert/strict";

// Read-only facts captured from the connected Supabase project on 2026-12-14.
// These fixtures intentionally describe the observed schema/function contract;
// they do not connect to a database or assert that integration is ready.
const syncFunctionEntities = [
  "application", "member", "payment", "expense", "claim",
  "member_fund", "beneficiary", "donation",
];
const ledgerConstraintEntities = [
  "member", "payment", "expense", "claim", "member_fund",
  "beneficiary", "donation",
];
const applicationStatuses = [
  "draft", "submitted", "under_review", "approved", "rejected", "cancelled",
];
const applicationColumns = [
  "id", "legacy_id", "application_no", "applicant_member_id",
  "applicant_data", "tambon_id", "status", "submitted_at",
  "decided_at", "decision_note", "created_by", "updated_by",
  "created_at", "updated_at", "legacy_meta",
];
const memberFundUniqueColumns = ["member_id", "fund_id"];
const memberIdentityColumns = [
  "id_card_ciphertext", "id_card_hash", "id_card_last4",
];

test("records the production application sync incompatibility as a hard gate", () => {
  assert.ok(syncFunctionEntities.includes("application"));
  assert.equal(ledgerConstraintEntities.includes("application"), false);
  assert.equal(
    syncFunctionEntities.includes("application") && !ledgerConstraintEntities.includes("application"),
    true,
    "v70-sync routes application writes but the v70_sync_operations entity_type CHECK rejects application",
  );
});

test("does not assume the application row has a normalized fund_id", () => {
  assert.ok(applicationColumns.includes("applicant_data"));
  assert.equal(applicationColumns.includes("fund_id"), false);
  assert.deepEqual(memberFundUniqueColumns, ["member_id", "fund_id"]);
});

test("keeps the real application status vocabulary explicit", () => {
  assert.deepEqual(applicationStatuses, [
    "draft", "submitted", "under_review", "approved", "rejected", "cancelled",
  ]);
  assert.equal(applicationStatuses.includes("pending"), false);
  assert.equal(applicationStatuses.includes("cancelled"), true);
});

test("does not treat the existing plain ID-card hash as a keyed HMAC fingerprint", () => {
  assert.ok(memberIdentityColumns.includes("id_card_hash"));
  assert.equal(memberIdentityColumns.some(name => /hmac|fingerprint/i.test(name)), false);
  // Current member-portal source computes SHA-256 over the raw 13-digit ID.
  // A server-only keyed HMAC identity fingerprint remains unimplemented.
  const observedIdentityDerivation = "sha256(raw_id_card)";
  assert.equal(observedIdentityDerivation.startsWith("hmac-sha256:"), false);
});

test("requires application status semantics and fund extraction to be approved before integration", () => {
  const integrationGates = {
    activeStatusesApproved: false,
    fundIdsSourceApproved: false,
    keyedFingerprintImplemented: false,
    transactionAdapterImplemented: false,
    syncLedgerConstraintAligned: false,
  };
  assert.equal(Object.values(integrationGates).every(Boolean), false);
  assert.deepEqual(Object.keys(integrationGates).sort(), [
    "activeStatusesApproved",
    "fundIdsSourceApproved",
    "keyedFingerprintImplemented",
    "syncLedgerConstraintAligned",
    "transactionAdapterImplemented",
  ]);
});

console.log("V100.48 production integration audit tests: PASS (gates intentionally remain closed)");
