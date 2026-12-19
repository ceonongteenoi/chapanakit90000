# V101.69 — Fund fee projection and collection-only welfare scope audit

**Status:** source-only audit; no runtime changes.
**Purpose:** identify whether the current full-load adapter supplies enough fund metadata to calculate member arrears safely, and whether collection-only funds can enter the arrears population.

## Executive finding

**Do not implement page-scoped finance loading or a replacement overdue-count endpoint yet.** Two source-level gaps must be resolved first:

1. The current v67_funds PostgREST projection omits legacy_meta and does not select normalized entry/annual/per-death fee columns, while the adapter's fund mapper reads fee values from f.legacy_meta.
2. fin(m) includes every non-empty fund ID in a member's payment history. In finForFund, absence of a member-fund relationship is treated as an active membership. Therefore, a member-linked payment associated with a collection-only fund could cause entry-fee or annual arrears to be calculated for that fund unless the data model guarantees such rows cannot exist.

These are source-path risks, not proof that any current production row is misclassified. No production records were inspected or changed in this audit.

## Finding 1 — Fund fee metadata is not in the selected projection

The current selectByTable.v67_funds projection in index.html selects:

- id, legacy_id, fund_code, name, tambon_id, opening_balance, is_active, notes, monthly_contribution

The adapter subsequently maps entryFee, annualFee, and perDeathFee from f.legacy_meta. The selected projection does not include legacy_meta, so these fee values cannot be populated from that field through this query. The mapped values therefore become zero and finForFund falls back to global S.settings.entry / S.settings.due where applicable.

The current projection also does not select explicit normalized fee columns. Before changing the projection, inspect the actual Production schema and authoritative fee source using read-only metadata inspection; do not infer column names or run a migration.

### Required resolution

- Confirm the canonical fee fields and whether they live in normalized columns or legacy_meta.
- Select only the approved, non-sensitive fee fields needed by the client.
- Add adapter-level tests that execute the real mapping from a raw row using the exact selected projection.
- Verify parity against the existing finance calculation with synthetic fixtures for each fund's fee overrides and global fallbacks.
- Do not silently replace a missing fund-specific fee with a global fee unless that fallback is the approved business rule.

## Finding 2 — Payment history can introduce a fund without a membership link

The current fin(m) fund set is the union of m.funds and every non-empty fundId in the member's payment history. When no fund IDs exist, it falls back to F1.

In finForFund, membership status is currently derived as follows:

```js
membershipStatus = membership
  ? String(membership.status || 'unknown')
  : 'active'
```

Consequently, a fund introduced only by a payment row has no matching member_funds relationship but is treated as active for arrears calculation. This behavior may be valid for a documented legacy compatibility case, but it is not a safe default for a collection-only fund.

The adapter maps v70_donations to payment-like objects with memberId: null, so those donation records do not enter a member's IDX.pm bucket through the member index. However, v67_payments rows retain their mapped member ID and fund ID. The code alone does not prove that a collection-only fund can never be represented by a member-linked payment row.

### Required resolution

- Establish a canonical, explicit fund classification: membership/enrollment fund versus collection-only fund.
- Define how legacy v67_payments rows for collection-only funds are represented and whether they may have a member ID.
- Exclude collection-only funds from member arrears by an authoritative classification rule, not by matching the Thai fund name or guessing a legacy ID.
- Treat missing or unknown fund classification as review-required / not eligible for automatic arrears, rather than silently assuming active membership.
- Preserve any intentional legacy F1 compatibility only after confirming it cannot map to the collection-only fund.
- Add tests for membership fund with active link; payment-only fund with no link; collection-only fund with and without member-linked historical payment; unknown classification; and legacy F1 fallback.

## Impact on finance badge

The shared navigation badge counts normal-status members for whom fin(m).owedAmt > 0. Until fee projection and fund classification are verified, the result may be affected by incorrect fee fallbacks or by payment-only fund inclusion.

Keep the existing full-load path and current UI behavior unchanged until a verified business rule and source mapping are available. Do not replace the badge with a simple SQL count or partial-load result.

## Gates before implementation

1. Read-only Production schema inspection to identify authoritative fund fee and classification fields.
2. Confirm the three-fund business model: two membership/enrollment funds and the collection-only welfare fund.
3. Confirm the legacy mapping for each fund using approved identifiers and data dictionary evidence.
4. Add real-adapter projection/mapping parity tests and the fund-scope regression cases above.
5. Compare the new result against the current full-load baseline using synthetic/disposable data.
6. Only after explicit approval, propose the narrowest runtime change. Any DB/RPC/RLS/Auth/Edge Function changes require separate explicit approval.

## Explicitly unchanged

- No runtime changes to index.html.
- No Supabase schema, migration, RLS, Auth, Storage, RPC, Edge Function, or production-data changes.
- No Preview, Deploy, or Production changes.
- No change to the current finance badge or fin(m) behavior.