import assert from "node:assert/strict";
import test from "node:test";
import { reconcileFundCollections } from "../supabase/functions/v70-sync/financial-reconciliation.mjs";

const funds = [{ id: "A", name: "Fund A" }, { id: "B", name: "Fund B" }];
const payments = [
  { id: "p1", fundId: "A", amount: 100, paymentStatus: "paid" },
  { id: "p2", fundId: "A", amount: 40, paymentStatus: "pending" },
  { id: "p3", fundId: "B", amount: 20, paymentStatus: "paid" },
];
const donations = [
  { id: "d1", fundId: "A", amount: 50.25, paymentStatus: "paid" },
];

test("net collections subtract one completed linked full refund from its own fund", () => {
  const result = reconcileFundCollections({
    funds, payments, donations,
    refunds: [
      { id: "r1", sourceType: "payment", sourceId: "p1", fundId: "A", amount: 100, status: "completed" },
      { id: "r2", sourceType: "payment", sourceId: "p2", fundId: "A", amount: 40, status: "completed" },
      { id: "r3", sourceType: "payment", sourceId: "p3", fundId: "B", amount: 20, status: "pending" },
    ],
  });
  assert.deepEqual(result.rows, [
    { fundId: "A", fundName: "Fund A", grossPayments: 100, grossDonations: 50.25, refunds: 100, netCollections: 50.25, paymentCount: 1, donationCount: 1, refundCount: 1 },
    { fundId: "B", fundName: "Fund B", grossPayments: 20, grossDonations: 0, refunds: 0, netCollections: 20, paymentCount: 1, donationCount: 0, refundCount: 0 },
  ]);
  assert.equal(result.totals.netCollections, 70.25);
  assert.equal(result.totals.refunds, 100);
  assert.equal(result.readOnly, true);
});

test("pending and failed refunds never reduce gross or net collections", () => {
  const result = reconcileFundCollections({
    funds: [funds[0]], payments: [payments[0]],
    refunds: [
      { id: "r1", sourceType: "payment", sourceId: "p1", fundId: "A", amount: 100, status: "pending" },
      { id: "r2", sourceType: "payment", sourceId: "p1", fundId: "A", amount: 100, status: "failed" },
    ],
  });
  assert.equal(result.rows[0].netCollections, 100);
  assert.equal(result.rows[0].refunds, 0);
});

test("ambiguous duplicate refunds fail closed and are not subtracted", () => {
  const result = reconcileFundCollections({
    funds: [funds[0]], payments: [payments[0]],
    refunds: [
      { id: "r1", sourceType: "payment", sourceId: "p1", fundId: "A", amount: 100, status: "completed" },
      { id: "r2", sourceType: "payment", sourceId: "p1", fundId: "A", amount: 100, status: "completed" },
    ],
  });
  assert.equal(result.rows[0].refunds, 0);
  assert.equal(result.rows[0].netCollections, 100);
  assert.equal(result.exceptions.duplicateRefundSourceCount, 2);
});

test("unmatched, cross-fund, and amount-mismatched refunds are excluded and counted", () => {
  const result = reconcileFundCollections({
    funds, payments: [payments[0], { id: "p4", fundId: "A", amount: 25, paymentStatus: "paid" }],
    refunds: [
      { id: "r1", sourceType: "payment", sourceId: "missing", fundId: "A", amount: 1, status: "completed" },
      { id: "r2", sourceType: "payment", sourceId: "p1", fundId: "B", amount: 100, status: "completed" },
      { id: "r3", sourceType: "payment", sourceId: "p4", fundId: "A", amount: 24, status: "completed" },
    ],
  });
  assert.equal(result.rows[0].netCollections, 125);
  assert.equal(result.exceptions.unmatchedRefundCount, 1);
  assert.equal(result.exceptions.crossFundRefundCount, 1);
  assert.equal(result.exceptions.amountMismatchRefundCount, 1);
});

test("unpaid, invalid, unassigned, and unknown-fund collections do not enter totals", () => {
  const result = reconcileFundCollections({
    funds: [funds[0]],
    payments: [
      { id: "p1", fundId: "A", amount: 10, paymentStatus: "pending" },
      { id: "p2", fundId: null, amount: 20, paymentStatus: "paid" },
      { id: "p3", fundId: "missing", amount: 30, paymentStatus: "paid" },
      { id: "p4", fundId: "A", amount: -1, paymentStatus: "paid" },
    ],
  });
  assert.equal(result.totals.netCollections, 0);
  assert.equal(result.exceptions.unassignedCollectionCount, 1);
  assert.equal(result.exceptions.unknownFundCollectionCount, 1);
  assert.equal(result.exceptions.invalidCollectionCount, 1);
});

test("reconciliation is pure and tolerates absent collections", () => {
  const input = { funds: [funds[0]], payments: [payments[0]], refunds: [] };
  const before = JSON.stringify(input);
  const result = reconcileFundCollections(input);
  assert.equal(JSON.stringify(input), before);
  assert.equal(reconcileFundCollections(null).rows.length, 0);
});

test("amounts with fractions smaller than one satang are rejected rather than rounded", () => {
  const result = reconcileFundCollections({
    funds: [funds[0]],
    payments: [{ id: "p1", fundId: "A", amount: 10.001, paymentStatus: "paid" }],
    refunds: [{ id: "r1", sourceType: "payment", sourceId: "p1", fundId: "A", amount: 10, status: "completed" }],
  });
  assert.equal(result.totals.netCollections, 0);
  assert.equal(result.exceptions.invalidCollectionCount, 1);
  assert.equal(result.exceptions.unmatchedRefundCount, 1);
});


test("duplicate refund IDs are rejected even when attached to different source rows", () => {
  const result = reconcileFundCollections({
    funds: [funds[0]],
    payments: [
      { id: "p1", fundId: "A", amount: 100, paymentStatus: "paid" },
      { id: "p2", fundId: "A", amount: 40, paymentStatus: "paid" },
    ],
    refunds: [
      { id: "same-refund", sourceType: "payment", sourceId: "p1", fundId: "A", amount: 100, status: "completed" },
      { id: "same-refund", sourceType: "payment", sourceId: "p2", fundId: "A", amount: 40, status: "completed" },
    ],
  });
  assert.equal(result.totals.refunds, 0);
  assert.equal(result.totals.netCollections, 140);
  assert.equal(result.exceptions.duplicateRefundIdCount, 2);
});

test("duplicate or invalid fund identities are excluded and legacy refunded rows are surfaced", () => {
  const result = reconcileFundCollections({
    funds: [
      { id: "A", name: "Fund A" },
      { id: "A", name: "Duplicate Fund A" },
      { id: null, name: "Invalid Fund" },
      { id: "B", name: "Fund B" },
    ],
    payments: [
      { id: "p1", fundId: "A", amount: 100, paymentStatus: "paid" },
      { id: "p2", fundId: "B", amount: 25, paymentStatus: "paid" },
      { id: "p3", fundId: "B", amount: 10, paymentStatus: "refunded" },
    ],
  });
  assert.deepEqual(result.rows.map((row) => row.fundId), ["B"]);
  assert.equal(result.totals.netCollections, 25);
  assert.equal(result.exceptions.invalidFundCount, 1);
  assert.equal(result.exceptions.duplicateFundIdCount, 2);
  assert.equal(result.exceptions.unknownFundCollectionCount, 1);
  assert.equal(result.exceptions.legacyRefundedCollectionCount, 1);
});


test("refund ID collision with a pending row blocks the completed row", () => {
  const result = reconcileFundCollections({
    funds: [funds[0]],
    payments: [payments[0]],
    refunds: [
      { id: "reused-id", sourceType: "payment", sourceId: "p1", fundId: "A", amount: 100, status: "completed" },
      { id: "reused-id", sourceType: "payment", sourceId: "p1", fundId: "A", amount: 100, status: "pending" },
    ],
  });
  assert.equal(result.rows[0].refunds, 0);
  assert.equal(result.rows[0].netCollections, 100);
  assert.equal(result.exceptions.duplicateRefundIdCount, 1);
});


test("aggregate totals stay at exact satang precision across funds", () => {
  const result = reconcileFundCollections({
    funds: [{ id: "A" }, { id: "B" }],
    payments: [
      { id: "p1", fundId: "A", amount: 0.1, paymentStatus: "paid" },
      { id: "p2", fundId: "B", amount: 0.2, paymentStatus: "paid" },
    ],
    donations: [
      { id: "d1", fundId: "A", amount: 0.1, paymentStatus: "paid" },
      { id: "d2", fundId: "B", amount: 0.2, paymentStatus: "paid" },
    ],
    refunds: [],
  });
  assert.equal(result.rows[0].netCollections, 0.2);
  assert.equal(result.rows[1].netCollections, 0.4);
  assert.equal(result.totals.grossPayments, 0.3);
  assert.equal(result.totals.grossDonations, 0.3);
  assert.equal(result.totals.netCollections, 0.6);
});
