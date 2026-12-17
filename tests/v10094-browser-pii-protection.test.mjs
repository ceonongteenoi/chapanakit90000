import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const c = JSON.parse(await readFile(
  new URL("./fixtures/v10094-browser-pii-protection.json", import.meta.url),
  "utf8",
));

test("V100.94 is design-only and does not mutate live systems", () => {
  assert.equal(c.scope, "security-design-contract-only");
  assert.equal(c.productionChanged, false);
  assert.equal(c.supabaseMutations, false);
  assert.equal(c.secretsChanged, false);
  assert.equal(c.memberRowsRead, false);
  assert.equal(c.paymentRowsRead, false);
});

test("inventory records all observed browser and application-data exposure paths", () => {
  for (const value of Object.values(c.observedRisks)) assert.equal(value, true);
});

test("prohibit unsafe shortcuts that can break workflows or expose secrets", () => {
  assert.equal(c.prohibitedQuickFixes.length, 4);
  assert.ok(c.prohibitedQuickFixes.some(x => x.includes("strip idc")));
  assert.ok(c.prohibitedQuickFixes.some(x => x.includes("HMAC secret")));
  assert.ok(c.prohibitedQuickFixes.some(x => x.includes("whole applicant_data")));
});

test("target architecture keeps sensitive processing server-side", () => {
  assert.equal(c.targetControls.browserPersistsFullIdCard, false);
  assert.equal(c.targetControls.browserPersistsCiphertextOrHmac, false);
  assert.equal(c.targetControls.applicationReadUsesRoleBasedDto, true);
  assert.equal(c.targetControls.defaultApplicationReadMasksIdCard, true);
  assert.equal(c.targetControls.privilegedFullDataReadIsAudited, true);
  assert.equal(c.targetControls.enrollmentHmacComputedServerSide, true);
  assert.equal(c.targetControls.duplicateSameFundIsAtomic, true);
  assert.equal(c.targetControls.crossFundDuplicateRemainsWarning, true);
  assert.equal(c.targetControls.draftWithPiiIsServerPersistedOrMemoryOnly, true);
  assert.equal(c.targetControls.logsAndAnalyticsExcludePii, true);
});

test("all release gates are explicit", () => {
  assert.equal(c.requiredGates.length, 6);
  assert.ok(c.requiredGates.includes("test with synthetic data in isolated staging"));
  assert.ok(c.requiredGates.includes("explicit approval for live secrets, schema, Edge Function or Production changes"));
});
