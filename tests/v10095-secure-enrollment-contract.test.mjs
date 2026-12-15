import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const c = JSON.parse(await readFile(
  new URL("./fixtures/v10095-secure-enrollment-contract.json", import.meta.url),
  "utf8",
));

test("V100.95 is metadata/contract only", () => {
  assert.equal(c.scope, "contract-and-metadata-review-only");
  assert.equal(c.productionChanged, false);
  assert.equal(c.supabaseMutations, false);
  assert.equal(c.secretsChanged, false);
  assert.equal(c.memberRowsRead, false);
  assert.equal(c.paymentRowsRead, false);
});

test("schema review records duplicate and sensitive-field constraints", () => {
  for (const value of Object.values(c.schema)) assert.equal(value, true);
  assert.equal(c.schema.memberFundsHasUniqueMemberFundIndex, true);
});

test("existing RLS scope is preserved as a required authorization boundary", () => {
  for (const value of Object.values(c.rls)) assert.equal(value, true);
});

test("server must verify JWT, active profile, permissions and tambon", () => {
  assert.equal(c.authorization.verifyJwt, true);
  assert.equal(c.authorization.activeProfileRequired, true);
  assert.equal(c.authorization.permissionAndTambonCheckedServerSide, true);
  assert.equal(c.authorization.roleFromRequestBodyAllowed, false);
  assert.equal(c.authorization.trustUserEditableMetadataForAuthorization, false);
  assert.equal(c.authorization.defaultToServiceRoleBypass, false);
});

test("client cannot supply hashes, ciphertext, roles or arbitrary applicant JSON", () => {
  assert.equal(c.request.acceptArbitraryApplicantDataJsonb, false);
  assert.equal(c.request.acceptCallerSuppliedHash, false);
  assert.equal(c.request.acceptCallerSuppliedCiphertext, false);
  assert.equal(c.request.acceptCallerSuppliedRole, false);
  assert.equal(c.request.idCardTransientOnly, true);
  assert.equal(c.request.responseEchoesFullIdCard, false);
});

test("duplicate semantics and atomicity match the fund business rules", () => {
  assert.equal(c.businessRules.sameFundDuplicateBlocked, true);
  assert.equal(c.businessRules.crossFundDuplicateWarningOnly, true);
  assert.equal(c.businessRules.sameFundRaceIsAtomic, true);
  assert.equal(c.businessRules.idempotencyRequired, true);
  assert.equal(c.businessRules.partialWritesRolledBack, true);
});

test("unresolved lifecycle decisions block implementation", () => {
  for (const value of Object.values(c.unresolved)) assert.equal(value, true);
  assert.equal(c.requiredGates.length, 6);
});
