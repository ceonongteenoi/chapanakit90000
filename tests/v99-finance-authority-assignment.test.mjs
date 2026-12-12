import test from "node:test";
import assert from "node:assert/strict";
import {
  validateFinanceAuthorityAssignments,
  resolveFinanceAuthority,
  checkFinanceSeparationOfDuties
} from "../src/finance/authority-assignment.mjs";

const base = {
  id: "assignment-1", principalId: "user-treasurer", role: "treasurer",
  fund: "four-tambon", transactionType: "expense", stages: ["review"],
  activeFrom: "2026-01-01T00:00:00.000Z", activeUntil: "2027-01-01T00:00:00.000Z",
  delegatePrincipalId: null
};

test("validates scoped assignment with explicit time window", () => {
  assert.equal(validateFinanceAuthorityAssignments([base]).valid, true);
});

test("rejects invalid role, scope, duplicate IDs and malformed delegation", () => {
  const invalid = [
    { ...base, role: "member" },
    { ...base, fund: "all-funds" },
    { ...base, id: "assignment-1", delegatePrincipalId: "user-delegate" },
    { ...base, id: "assignment-1" }
  ];
  assert.equal(validateFinanceAuthorityAssignments(invalid).valid, false);
});

test("authority is limited to matching fund, transaction type, stage and active time", () => {
  const assignments = [base];
  assert.equal(resolveFinanceAuthority(assignments, {
    principalId: "user-treasurer", fund: "four-tambon", transactionType: "expense",
    stage: "review", at: "2026-06-01T10:00:00.000Z"
  }).authorized, true);
  for (const change of [
    { fund: "lad-bua-khao" }, { transactionType: "income" }, { stage: "final_approve" },
    { at: "2027-01-01T00:00:00.000Z" }
  ]) {
    const request = { principalId: "user-treasurer", fund: "four-tambon", transactionType: "expense", stage: "review", at: "2026-06-01T10:00:00.000Z", ...change };
    assert.equal(resolveFinanceAuthority(assignments, request).authorized, false);
  }
});

test("delegation works only within its explicitly bounded period", () => {
  const delegated = {
    ...base, delegatePrincipalId: "user-delegate", delegateRole: "treasurer",
    delegationFrom: "2026-05-01T00:00:00.000Z", delegationUntil: "2026-06-01T00:00:00.000Z"
  };
  assert.equal(resolveFinanceAuthority([delegated], {
    principalId: "user-delegate", fund: "four-tambon", transactionType: "expense",
    stage: "review", at: "2026-05-15T12:00:00.000Z"
  }).delegated, true);
  assert.equal(resolveFinanceAuthority([delegated], {
    principalId: "user-delegate", fund: "four-tambon", transactionType: "expense",
    stage: "review", at: "2026-06-01T00:00:00.000Z"
  }).authorized, false);
});

test("separation of duties blocks creator/reviewer/final approver overlap", () => {
  assert.equal(checkFinanceSeparationOfDuties({
    creatorId: "a", reviewerId: "b", finalApproverIds: ["c", "d"]
  }).valid, true);
  for (const input of [
    { creatorId: "a", reviewerId: "a", finalApproverIds: ["c"] },
    { creatorId: "a", reviewerId: "b", finalApproverIds: ["a"] },
    { creatorId: "a", reviewerId: "b", finalApproverIds: ["b"] },
    { creatorId: "a", reviewerId: "b", finalApproverIds: ["c", "c"] }
  ]) assert.equal(checkFinanceSeparationOfDuties(input).valid, false);
});
