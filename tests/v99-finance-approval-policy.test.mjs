import test from "node:test";
import assert from "node:assert/strict";
import {
  FINANCE_APPROVAL_POLICY_DECISIONS,
  FINANCE_ROLE_CAPABILITY_PROPOSAL,
  FINANCE_POLICY_FUNDS,
  getFinanceApprovalPolicyReadiness
} from "../src/finance/approval-policy.mjs";

test("policy covers both named funds without assigning guessed thresholds", () => {
  assert.deepEqual(FINANCE_POLICY_FUNDS.map(x=>x.key), ["four-tambon","lad-bua-khao"]);
  const thresholdDecisions = FINANCE_APPROVAL_POLICY_DECISIONS.filter(x=>x.key.includes("threshold"));
  assert.equal(thresholdDecisions.length, 4);
  assert.ok(thresholdDecisions.every(x=>x.value===null && x.status==="needs_confirmation"));
});

test("role proposal mirrors existing application role IDs and keeps auditor read-only", () => {
  assert.deepEqual(Object.keys(FINANCE_ROLE_CAPABILITY_PROPOSAL).sort(), ["admin","auditor","collector","executive","member","registrar","treasurer"]);
  assert.equal(FINANCE_ROLE_CAPABILITY_PROPOSAL.auditor.readOnlyAudit, true);
  assert.equal(FINANCE_ROLE_CAPABILITY_PROPOSAL.auditor.canReview, false);
  assert.equal(FINANCE_ROLE_CAPABILITY_PROPOSAL.auditor.canFinalApprove, false);
  assert.equal(FINANCE_ROLE_CAPABILITY_PROPOSAL.collector.canFinalApprove, false);
  assert.equal(FINANCE_ROLE_CAPABILITY_PROPOSAL.treasurer.canFinalApprove, false);
  assert.equal(FINANCE_ROLE_CAPABILITY_PROPOSAL.executive.canReview, false);
});

test("policy cannot be considered ready while any business decision is unresolved", () => {
  const readiness = getFinanceApprovalPolicyReadiness();
  assert.equal(readiness.ready, false);
  assert.equal(readiness.total, FINANCE_APPROVAL_POLICY_DECISIONS.length);
  assert.equal(readiness.confirmed, 0);
  assert.deepEqual(Array.from(readiness.unresolved), FINANCE_APPROVAL_POLICY_DECISIONS.map(x=>x.key));
});

test("readiness requires explicit confirmation and a non-empty value for every decision", () => {
  const confirmed = FINANCE_APPROVAL_POLICY_DECISIONS.map(x=>({...x,status:"confirmed",value:"approved-policy-value"}));
  assert.equal(getFinanceApprovalPolicyReadiness(confirmed).ready, true);
  confirmed[0].value = null;
  assert.equal(getFinanceApprovalPolicyReadiness(confirmed).ready, false);
});
