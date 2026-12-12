import test from "node:test";
import assert from "node:assert/strict";
import {
  validateFinancePreApproval,
  freezeFinanceDraftSnapshot,
  verifyFinanceDraftSnapshot,
  canonicalFinanceDraft
} from "../src/finance/pre-approval-validation.mjs";

const draft = Object.freeze({
  fund: "four-tambon", transactionType: "expense", amount: 1200,
  transactionDate: "2026-06-15", reference: "EXP-001",
  payee: "ผู้รับเงิน", evidence: [{ kind: "receipt", reference: "DOC-001" }]
});

const assignment = (id, principalId, role, stages) => ({
  id, principalId, role, fund: "four-tambon", transactionType: "expense", stages,
  activeFrom: "2026-01-01T00:00:00.000Z", activeUntil: "2027-01-01T00:00:00.000Z",
  delegatePrincipalId: null
});

const assignments = [
  assignment("review-1", "reviewer", "treasurer", ["review"]),
  assignment("approve-1", "approver", "executive", ["final_approve"])
];
const matrix = [{
  fund: "four-tambon", transactionType: "expense", status: "confirmed",
  bands: [{ minAmount: 0, maxAmount: null, finalApproverCount: 1, finalApproverRoles: ["executive"] }]
}];

test("accepts a structurally valid draft and explicit confirmed policy context", () => {
  const result = validateFinancePreApproval({
    draft,
    context: {
      matrices: matrix, assignments, creatorId: "creator", reviewerId: "reviewer",
      finalApproverIds: ["approver"], requireAuthority: true, policyConfirmed: true,
      at: "2026-06-15T10:00:00.000Z",
      requirements: { payeeRequired: true, evidenceRequired: true }
    }
  });
  assert.equal(result.valid, true);
  assert.equal(result.ready, true);
  assert.equal(result.checks.reviewerAuthorized, true);
  assert.equal(result.checks.approversAuthorized, true);
});

test("rejects missing or invalid core transaction fields", () => {
  const result = validateFinancePreApproval({ draft: {
    ...draft, fund: "unknown", transactionType: "transfer", amount: 0,
    transactionDate: "not-a-date", reference: " "
  } });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(item => item.code === "fund.invalid"));
  assert.ok(result.errors.some(item => item.code === "transaction_type.invalid"));
  assert.ok(result.errors.some(item => item.code === "amount.invalid"));
  assert.ok(result.errors.some(item => item.code === "date.invalid"));
  assert.ok(result.errors.some(item => item.code === "reference.missing"));
});

test("applies payee, member and evidence requirements only when explicitly configured", () => {
  const strict = validateFinancePreApproval({
    draft: { ...draft, payee: "", evidence: [] },
    context: { requirements: { payeeRequired: true, memberRequired: true, evidenceRequired: true } }
  });
  assert.ok(strict.errors.some(item => item.code === "payee.required"));
  assert.ok(strict.errors.some(item => item.code === "member.required"));
  assert.ok(strict.errors.some(item => item.code === "evidence.required"));
  assert.equal(validateFinancePreApproval({ draft: { ...draft, payee: "", evidence: [] } }).valid, true);
});

test("rejects an invalid confirmed matrix and does not guess unconfirmed bands", () => {
  const invalidMatrix = validateFinancePreApproval({
    draft: { ...draft, amount: 2000 },
    context: { matrices: [{ ...matrix[0], bands: [
      { minAmount: 0, maxAmount: 1000, finalApproverCount: 1, finalApproverRoles: ["executive"] },
      { minAmount: 1100, maxAmount: null, finalApproverCount: 1, finalApproverRoles: ["executive"] }
    ] }] }
  });
  assert.ok(invalidMatrix.errors.some(item => item.code === "matrix.invalid"));
  const pending = validateFinancePreApproval({ draft, context: { matrices: [{ ...matrix[0], status: "needs_confirmation", bands: [] }] } });
  assert.equal(pending.valid, true);
  assert.equal(pending.ready, false);
  assert.ok(pending.warnings.some(item => item.code === "matrix.unconfirmed"));
});

test("rejects missing authority, role mismatch, and separation-of-duties conflicts", () => {
  const missing = validateFinancePreApproval({
    draft, context: { requireAuthority: true, assignments, creatorId: "creator", reviewerId: "unknown", finalApproverIds: ["approver"], at: "2026-06-15T10:00:00.000Z" }
  });
  assert.ok(missing.errors.some(item => item.code === "authority.reviewer"));
  const conflict = validateFinancePreApproval({
    draft, context: { requireAuthority: true, assignments, creatorId: "creator", reviewerId: "reviewer", finalApproverIds: ["reviewer"], at: "2026-06-15T10:00:00.000Z" }
  });
  assert.ok(conflict.errors.some(item => item.code === "separation_of_duties"));
});

test("rejects evidence payloads, URLs and unapproved metadata fields", () => {
  const result = validateFinancePreApproval({
    draft: { ...draft, evidence: [
      { kind: "receipt", reference: "https://example.invalid/receipt" },
      { kind: "receipt", reference: "DOC-2", dataUrl: "data:image/png;base64,abc" }
    ] }
  });
  assert.ok(result.errors.some(item => item.code === "evidence.invalid"));
});

test("rejects approver role that does not match the confirmed amount band", () => {
  const result = validateFinancePreApproval({
    draft,
    context: {
      matrices: [{ ...matrix[0], bands: [{ minAmount: 0, maxAmount: null, finalApproverCount: 1, finalApproverRoles: ["treasurer"] }] }],
      assignments, creatorId: "creator", reviewerId: "reviewer", finalApproverIds: ["approver"],
      requireAuthority: true, policyConfirmed: true, at: "2026-06-15T10:00:00.000Z"
    }
  });
  assert.ok(result.errors.some(item => item.code === "authority.approver_role"));
});

test("snapshot is deeply frozen and detects changed data or stale revision", () => {
  const mutable = { ...draft, nested: { note: "initial" } };
  const snapshot = freezeFinanceDraftSnapshot(mutable, 3);
  assert.equal(Object.isFrozen(snapshot.snapshot), true);
  assert.equal(Object.isFrozen(snapshot.snapshot.nested), true);
  assert.equal(verifyFinanceDraftSnapshot(mutable, snapshot, 3).valid, true);
  assert.equal(verifyFinanceDraftSnapshot({ ...mutable, amount: 1300 }, snapshot, 3).valid, false);
  assert.equal(verifyFinanceDraftSnapshot(mutable, snapshot, 4).valid, false);
});

test("canonical snapshot comparison is key-order independent", () => {
  assert.equal(canonicalFinanceDraft({ b: 2, a: 1 }), canonicalFinanceDraft({ a: 1, b: 2 }));
});
