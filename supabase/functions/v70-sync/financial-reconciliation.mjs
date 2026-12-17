/**
 * Pure reconciliation contract for linked full refunds.
 *
 * This helper is deliberately not wired to Production reads or writes. It
 * accepts already-authorized, normalized rows and fails closed on ambiguous
 * refund links so a refund can never reduce collections twice.
 */
const money = (value) => {
  if (!Number.isFinite(value) || value <= 0) return null;
  const cents = Math.round(value * 100);
  return Number.isSafeInteger(cents) && Math.abs(value * 100 - cents) < 1e-7 ? cents : null;
};
const keyOf = (type, id) => type + ":" + String(id ?? "");

export function reconcileFundCollections(input = {}) {\n  const { funds = [], payments = [], donations = [], refunds = [] } = input ?? {};
  const rows = new Map();
  for (const fund of funds) {
    if (fund?.id == null || rows.has(String(fund.id))) continue;
    rows.set(String(fund.id), {
      fundId: String(fund.id),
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

  const sourceIndex = new Map();
  const exceptions = {
    invalidCollectionCount: 0,
    unassignedCollectionCount: 0,
    unknownFundCollectionCount: 0,
    invalidRefundCount: 0,
    duplicateRefundSourceCount: 0,
    unmatchedRefundCount: 0,
    crossFundRefundCount: 0,
    amountMismatchRefundCount: 0,
  };

  const addCollections = (items, type) => {
    for (const item of items ?? []) {
      const amount = money(item?.amount);
      if (amount == null || item?.id == null || item?.paymentStatus !== "paid") {
        if (item?.paymentStatus === "paid") exceptions.invalidCollectionCount++;
        continue;
      }
      if (item?.fundId == null || item.fundId === "") {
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

  const completed = [];
  for (const refund of refunds ?? []) {
    if (refund?.status !== "completed") continue;
    const amount = money(refund?.amount);
    if (amount == null || !["payment", "donation"].includes(refund?.sourceType) || refund?.sourceId == null) {
      exceptions.invalidRefundCount++;
      continue;
    }
    completed.push({ ...refund, amountCents: amount, sourceKey: keyOf(refund.sourceType, refund.sourceId) });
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
    if (refund.fundId == null || String(refund.fundId) !== original.fundId) {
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

  return {
    rows: [...rows.values()],
    totals,
    exceptions,
    readOnly: true,
    policy: "completed-linked-full-refunds-only",
  };
}
