/**
 * Pure reconciliation contract for linked full refunds.
 *
 * This helper is deliberately not wired to Production reads or writes. It
 * accepts already-authorized, normalized rows and fails closed on ambiguous
 * fund and refund identities so a refund cannot reduce collections twice.
 */
const money = (value) => {
  if (!Number.isFinite(value) || value <= 0) return null;
  const cents = Math.round(value * 100);
  return Number.isSafeInteger(cents) && Math.abs(value * 100 - cents) < 1e-7 ? cents : null;
};
const keyOf = (type, id) => type + ":" + String(id ?? "");
const validId = (id) => id != null && String(id).trim() !== "";

export function reconcileFundCollections(input = {}) {
  const { funds = [], payments = [], donations = [], refunds = [] } = input ?? {};
  const rows = new Map();
  const fundIdCounts = new Map();
  const exceptions = {
    invalidFundCount: 0,
    duplicateFundIdCount: 0,
    invalidCollectionCount: 0,
    unassignedCollectionCount: 0,
    unknownFundCollectionCount: 0,
    legacyRefundedCollectionCount: 0,
    invalidRefundCount: 0,
    duplicateRefundIdCount: 0,
    duplicateRefundSourceCount: 0,
    unmatchedRefundCount: 0,
    crossFundRefundCount: 0,
    amountMismatchRefundCount: 0,
  };

  for (const fund of funds ?? []) {
    if (!validId(fund?.id)) {
      exceptions.invalidFundCount++;
      continue;
    }
    const id = String(fund.id);
    fundIdCounts.set(id, (fundIdCounts.get(id) ?? 0) + 1);
  }
  for (const fund of funds ?? []) {
    if (!validId(fund?.id)) continue;
    const id = String(fund.id);
    if (fundIdCounts.get(id) !== 1 || rows.has(id)) continue;
    rows.set(id, {
      fundId: id,
      fundName: String(fund.name ?? fund.id),
      grossPayments: 0,
      grossDonations: 0,
      refunds: 0,
      netCollections: 0,
      paymentCount: 0,
      donationCount: 0,
      refundCount: 0,
    });
  }
  for (const count of fundIdCounts.values()) {
    if (count > 1) exceptions.duplicateFundIdCount += count;
  }

  const sourceIndex = new Map();
  const addCollections = (items, type) => {
    for (const item of items ?? []) {
      if (item?.paymentStatus === "refunded") {
        exceptions.legacyRefundedCollectionCount++;
        continue;
      }
      if (item?.paymentStatus !== "paid") continue;
      const amount = money(item?.amount);
      if (amount == null || !validId(item?.id)) {
        exceptions.invalidCollectionCount++;
        continue;
      }
      if (!validId(item?.fundId)) {
        exceptions.unassignedCollectionCount++;
        continue;
      }
      const fundId = String(item.fundId);
      const fund = rows.get(fundId);
      if (!fund) {
        exceptions.unknownFundCollectionCount++;
        continue;
      }
      const sourceKey = keyOf(type, item.id);
      if (sourceIndex.has(sourceKey)) {
        exceptions.invalidCollectionCount++;
        continue;
      }
      sourceIndex.set(sourceKey, { type, id: String(item.id), fundId, amount });
      if (type === "payment") {
        fund.grossPayments += amount;
        fund.paymentCount++;
      } else {
        fund.grossDonations += amount;
        fund.donationCount++;
      }
    }
  };

  addCollections(payments, "payment");
  addCollections(donations, "donation");

  const refundIdCounts = new Map();
  for (const refund of refunds ?? []) {
    if (validId(refund?.id)) {
      const id = String(refund.id);
      refundIdCounts.set(id, (refundIdCounts.get(id) ?? 0) + 1);
    }
  }

  const completed = [];
  for (const refund of refunds ?? []) {
    if (refund?.status !== "completed") continue;
    const amount = money(refund?.amount);
    if (amount == null || !["payment", "donation"].includes(refund?.sourceType) ||
        !validId(refund?.sourceId) || !validId(refund?.id)) {
      exceptions.invalidRefundCount++;
      continue;
    }
    const id = String(refund.id);
    if (refundIdCounts.get(id) !== 1) {
      exceptions.duplicateRefundIdCount++;
      continue;
    }
    completed.push({
      ...refund,
      id,
      amountCents: amount,
      sourceKey: keyOf(refund.sourceType, refund.sourceId),
    });
  }

  const bySource = new Map();
  for (const refund of completed) {
    const group = bySource.get(refund.sourceKey) ?? [];
    group.push(refund);
    bySource.set(refund.sourceKey, group);
  }

  for (const [sourceKey, linked] of bySource) {
    if (linked.length !== 1) {
      exceptions.duplicateRefundSourceCount += linked.length;
      continue;
    }
    const refund = linked[0];
    const original = sourceIndex.get(sourceKey);
    if (!original) {
      exceptions.unmatchedRefundCount++;
      continue;
    }
    if (!validId(refund.fundId) || String(refund.fundId) !== original.fundId) {
      exceptions.crossFundRefundCount++;
      continue;
    }
    if (refund.amountCents !== original.amount) {
      exceptions.amountMismatchRefundCount++;
      continue;
    }
    const fund = rows.get(original.fundId);
    fund.refunds += refund.amountCents;
    fund.refundCount++;
  }

  for (const fund of rows.values()) {
    fund.netCollections = fund.grossPayments + fund.grossDonations - fund.refunds;
    for (const field of ["grossPayments", "grossDonations", "refunds", "netCollections"]) {
      fund[field] = Number((fund[field] / 100).toFixed(2));
    }
  }

  const totals = [...rows.values()].reduce((sum, fund) => ({
    grossPayments: sum.grossPayments + fund.grossPayments,
    grossDonations: sum.grossDonations + fund.grossDonations,
    refunds: sum.refunds + fund.refunds,
    netCollections: sum.netCollections + fund.netCollections,
    paymentCount: sum.paymentCount + fund.paymentCount,
    donationCount: sum.donationCount + fund.donationCount,
    refundCount: sum.refundCount + fund.refundCount,
  }), {
    grossPayments: 0, grossDonations: 0, refunds: 0, netCollections: 0,
    paymentCount: 0, donationCount: 0, refundCount: 0,
  });
  // Rows are already rounded to satang; normalize aggregate totals as well
  // so binary floating-point addition cannot leak fractional satang.
  for (const field of ["grossPayments", "grossDonations", "refunds", "netCollections"]) {
    totals[field] = Number(totals[field].toFixed(2));
  }

  return {
    rows: [...rows.values()],
    totals,
    exceptions,
    readOnly: true,
    policy: "completed-linked-full-refunds-only",
  };
}
