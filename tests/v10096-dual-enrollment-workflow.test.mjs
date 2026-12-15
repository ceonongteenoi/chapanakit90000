import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const c = JSON.parse(await readFile(
  new URL("./fixtures/v10096-dual-enrollment-workflow.json", import.meta.url), "utf8",
));

test("V100.96 is preview-only and does not touch live data", () => {
  assert.equal(c.scope, "dual-channel-workflow-contract-only");
  assert.equal(c.productionChanged, false);
  assert.equal(c.supabaseMutations, false);
  assert.equal(c.realMemberRowsRead, false);
  assert.equal(c.realPaymentRowsRead, false);
});

test("both intake channels converge on one shared pipeline", () => {
  for (const v of Object.values(c.channels)) assert.equal(v.createsPendingApplicationOnly, true);
  for (const v of Object.values(c.sharedPipeline)) assert.equal(v, true);
});

test("staff-assisted intake requires authenticated scoped permission", () => {
  const s = c.channels.staffAssisted;
  assert.equal(s.requiresStaffJwt, true);
  assert.equal(s.requiresActiveProfile, true);
  assert.equal(s.permission, "applications.create");
  assert.equal(s.tambonAndFundScopeRequired, true);
});

test("public intake is not allowed to create members or impersonate staff", () => {
  const p = c.channels.selfService;
  assert.equal(p.createsPendingApplicationOnly, true);
  assert.equal(p.clientMaySetActor, false);
  assert.equal(p.antiAbuseRequired, true);
  assert.equal(p.contactVerificationRequired, true);
});

test("only an authorized approval transition may create a member atomically", () => {
  assert.equal(c.lifecycle.initialStatus, "pending_review");
  assert.equal(c.lifecycle.memberCreatedBeforeApproval, false);
  assert.equal(c.lifecycle.memberCreatedOnlyAfterApproval, true);
  assert.equal(c.lifecycle.approvalAtomic, true);
  assert.equal(c.lifecycle.submitterMayApproveOwn, false);
  assert.equal(c.lifecycle.reviewAndApprovalPermissionsSeparate, true);
});

test("full ID card is absent from browser persistence, logs, analytics and response", () => {
  for (const key of ["fullIdInLocalStorage", "fullIdInLogs", "fullIdInAnalytics", "fullIdInResponse"]) {
    assert.equal(c.privacy[key], false, key);
  }
  assert.equal(c.privacy.publicTrackingUsesOpaqueReference, true);
});

test("duplicate and idempotency rules preserve fund requirements", () => {
  assert.equal(c.duplicates.sameFund, "block_atomically");
  assert.equal(c.duplicates.crossFund, "warning_requires_acknowledgement");
  assert.equal(c.duplicates.idempotencyReplayCreatesDuplicate, false);
});

test("unresolved release gates block live implementation", () => {
  assert.equal(c.requiredGates.length, 6);
});
