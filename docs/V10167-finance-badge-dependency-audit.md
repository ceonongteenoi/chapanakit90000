# V101.67 — Finance navigation badge dependency audit

**Status:** source-only audit; no runtime changes.
**Purpose:** determine whether the shared-shell overdue-member badge can safely be moved out of the global 17-table load.

## Decision

**Do not replace the finance badge with a standalone count yet.** Its current predicate is not a simple payment count. It evaluates every normal-status member using `fin(m)`, whose result depends on member/fund relationships, payment history, fund fee settings, levy records, and system settings. A new count source would need to reproduce the current calculation exactly, preserve the correct fund scope, and prove parity against a complete authorized baseline.

This audit does not authorize a new RPC, Edge Function, SQL view, migration, RLS change, or runtime modification.

## Exact current badge predicate

The navigation entry in `NAV` uses:

```js
S.members.filter(m => m.status === 'ปกติ' && fin(m).owedAmt > 0).length
```

It counts **members**, not overdue payment rows or total money owed. A member is counted once when the aggregate `fin(m).owedAmt` is positive.

The current `fin(m)` result aggregates per-fund calculations. Its `owedAmt` is the sum of annual arrears and unpaid entry fees. It does **not** include `levyOwed` in that returned `owedAmt`.

## Transitive calculation inputs verified in `index.html`

### Direct and indexed inputs

- `S.members`: candidate population and each member's `status`, `id`, `funds`, `fundMemberships`, `coverageStart`, `appliedAt`, `deathDate`, and `archivedAt`.
- `S.pays`, indexed as `IDX.pm` by `memberId`: payment history for each member, including `fundId`, `type`, `period`, `amount`, `date`, `voided`, and `paymentStatus`.
- `S.funds`, indexed as `IDX.f` by fund ID: `entryFee`, `annualFee`, `perDeathFee`, and fund name.
- `S.levies`: open levy records, used by `finForFund` to calculate a separate `levyOwed` value.
- `S.settings`: fallback `entry`, `due`, and `levy` values.
- `fundEntryFee(fundId)`: overrides the fund/settings entry-fee fallback when that helper is available.
- Current year `Y`: annual arrears are evaluated through the current year, with member death/archive years limiting the end year.

### Payment qualification

`isSettledPayment(p)` treats a payment as settled only when it exists, is not voided, and has either no `paymentStatus` or `paymentStatus === 'paid'`.

Within each fund, `finForFund`:
- filters a member's indexed payments to settled payments with the exact `fundId`;
- sums `entry` payments separately from `due` payments;
- groups dues by `period` (year);
- calculates annual remaining dues from the membership join year or member coverage/application date through the applicable end year;
- suppresses annual arrears when membership status is not active (but still computes the entry-fee balance, except when the member is archived);
- derives fee values from fund settings with system-setting fallbacks.

### Fund selection

`fin(m)` evaluates the union of:
- `m.funds`, and
- all non-empty `fundId` values in that member's payment history.

If this set is empty, it falls back to `F1`.

That behavior must be preserved or deliberately reconciled with the approved fund model before a new count endpoint is designed. In particular, the collection-only `กองทุนสวัสดิการลาดบัวขาว` must not accidentally become an enrollment/arrears population through legacy mappings or a missing fund classification.

## Why a simple count query is unsafe

1. Counting payment rows or unpaid due periods is not equivalent to counting members where `fin(m).owedAmt > 0`.
2. A member may be in multiple funds and must still count once.
3. The result depends on the full relevant payment history, not only current-period rows.
4. Void/payment-status semantics affect the result.
5. Annual due and entry-fee fallbacks can come from system settings or a helper override.
6. Membership status and archived/death dates affect the calculation window.
7. Fund membership review status changes whether annual arrears are calculated.
8. Fund mapping and collection-only classification must remain correct.
9. A denied or incomplete source must not become a plausible zero badge.

## Requirements before moving this badge

- Freeze the intended overdue-member business rule and fund inclusion/exclusion list, including explicit exclusion of the collection-only welfare fund from membership arrears.
- Build a pure, deterministic reference implementation of the existing calculation with a fixed `asOfYear` and explicit input types.
- Add parity fixtures covering multiple funds, no fund mapping, legacy `F1` fallback, missing payment status, voided payments, entry-fee arrears, partial annual dues, membership review status, archived members, death dates, and fee overrides.
- Verify the result against the current full-load `fin(m)` baseline using synthetic/disposable fixtures only.
- Design a server-authorized count source that applies the active profile's role, tambon, and fund scope before returning the count.
- Test all roles, all four tambons, central/non-central fund scopes, and permission overrides with disposable JWT/RLS fixtures.
- Return explicit load state, exact scope, and freshness metadata. A denied/failed/incomplete response must not render zero.
- Keep the current badge on the full-load path until the new source passes all gates.

## Explicitly unchanged

- No runtime changes to `index.html`.
- No Supabase schema, migration, RLS, Auth, Storage, Edge Function, RPC, or real-data changes.
- No changes to the current badge predicate or `fin(m)`.
- No Vercel Preview, deployment, or Production changes.
- No Merge or implementation approval is implied.
