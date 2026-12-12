import test from "node:test";
import assert from "node:assert/strict";
import {
  FINANCE_APPROVAL_MATRIX_KEYS,
  createFinanceApprovalMatrixDraft,
  validateFinanceApprovalBands,
  getFinanceApprovalMatrixReadiness
} from "../src/finance/approval-matrix.mjs";

test("draft matrix covers income and expense for both funds without inventing values", () => {
  const draft = createFinanceApprovalMatrixDraft();
  assert.deepEqual(draft.map(x => [x.fund, x.transactionType]), [
    ["four-tambon", "income"], ["four-tambon", "expense"],
    ["lad-bua-khao", "income"], ["lad-bua-khao", "expense"]
  ]);
  assert.equal(draft.length, FINANCE_APPROVAL_MATRIX_KEYS.length);
  assert.ok(draft.every(x => x.status === "needs_confirmation" && x.bands.length === 0));
  assert.equal(getFinanceApprovalMatrixReadiness(draft).ready, false);
});

test("valid bands are contiguous, non-overlapping, start at zero and end unbounded", () => {
  const result = validateFinanceApprovalBands([
    { minAmount: 0, maxAmount: 10000, finalApproverCount: 1, finalApproverRoles: ["executive"] },
    { minAmount: 10000, maxAmount: null, finalApproverCount: 2, finalApproverRoles: ["executive", "admin"] }
  ]);
  assert.equal(result.valid, true);
  assert.deepEqual(Array.from(result.errors), []);
});

test("rejects gaps, overlaps, missing final cap and invalid approver declarations", () => {
  const cases = [
    [{ minAmount: 1, maxAmount: null, finalApproverCount: 1, finalApproverRoles: ["executive"] }],
    [
      { minAmount: 0, maxAmount: 10000, finalApproverCount: 1, finalApproverRoles: ["executive"] },
      { minAmount: 10001, maxAmount: null, finalApproverCount: 1, finalApproverRoles: ["admin"] }
    ],
    [
      { minAmount: 0, maxAmount: 10000, finalApproverCount: 1, finalApproverRoles: ["executive"] },
      { minAmount: 9000, maxAmount: null, finalApproverCount: 1, finalApproverRoles: ["admin"] }
    ],
    [{ minAmount: 0, maxAmount: 10000, finalApproverCount: 0, finalApproverRoles: [] }]
  ];
  for (const bands of cases) assert.equal(validateFinanceApprovalBands(bands).valid, false);
});

test("requires all four fund/type matrices to be explicitly confirmed", () => {
  const matrices = createFinanceApprovalMatrixDraft().map(x => ({
    ...x, status: "confirmed",
    bands: [{ minAmount: 0, maxAmount: null, finalApproverCount: 1, finalApproverRoles: ["executive"] }]
  }));
  assert.equal(getFinanceApprovalMatrixReadiness(matrices).ready, true);
  matrices[2] = { ...matrices[2], status: "needs_confirmation" };
  assert.equal(getFinanceApprovalMatrixReadiness(matrices).ready, false);
});
