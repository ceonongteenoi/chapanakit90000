# V101.98 — Fund reconciliation and reporting boundary audit

Status: source/schema audit with static regression tests only. This is not a live ledger reconciliation and does not establish any Production balance.

## Scope reviewed

- `index.html` current main: legacy finance calculations, dashboard and Executive Command Center, V67 normalized read adapter.
- `supabase/migrations/20261129150434_v67_core_schema_and_rls.sql`: normalized payment, expense, fund, levy-round and levy-item schema.
- Repository source only. No Production rows, receipts, proof objects, or account data were queried.

## Findings

1. The legacy fund balance function computes each fund as opening balance + settled payments assigned to that fund − settled expenses assigned to that fund. The all-fund balance sums active funds. A payment or expense whose fund mapping is null is therefore not included in any fund balance.
2. Legacy settled-payment logic excludes locally voided payments and accepts records with no normalized status or status `paid`. It does not treat `pending` or `refunded` as cash received. Settled expenses similarly require no void flag and either no status or `paid`.
3. The ledger view keeps pending/refunded/voided rows visible for review, while its income/expense totals use the settled predicates. This distinction must be retained in any future report.
4. The 12-month legacy series aggregates settled receipts and expenses globally across funds. It is a consolidated trend, not a fund-by-fund reconciliation.
5. The Executive Command Center's tambon income is grouped by the member's tambon, not by the payment's fund. A member's payment to a central or other-tambon fund may therefore be attributed to the member's tambon in that comparison. This is an operational comparison, not a fund ledger.
6. The V67 adapter resolves payment, expense, donation and member-fund fund IDs through a mapping layer and records mapped/missing/unknown/invalid amounts in diagnostics. Unmapped rows receive a null fund ID and cannot be reconciled into a fund total until mapping is reviewed.
7. The current V67 levy-round projection omits `fund_id`, and the normalized levy-round mapping does not populate legacy `fundId`. The legacy arrears calculation then falls back to the member's primary fund for a levy without explicit fund identity. This can misattribute levy arrears in a multi-fund member case.
8. V67 normalized data is a read projection; its current presence does not establish that the displayed legacy finance report is a verified normalized-ledger statement. The Executive page itself warns that its totals are based on loaded app state and are not evidence for closing the central database ledger.

## Required reconciliation contract before runtime implementation

- Report each fund independently: opening balance, settled receipts, settled expenses, voided receipts, refunded receipts, pending receipts, pending/voided expenses, closing balance, and unmapped amount/count.
- Treat `paid` as received cash only. Keep pending, refunded, and voided amounts visible as separate status buckets; never fold them into settled receipts.
- Preserve fund identity from source row through adapter, aggregation, export, and statement. Do not infer a levy fund from a member's first/primary fund when the round has its own fund identity.
- Reconcile by stable normalized IDs and an explicit legacy-to-normalized mapping. Never add legacy KV and normalized rows together without a verified one-to-one reconciliation key.
- Separate the consolidated organization view from fund-level statements and tambon operational comparisons. Avoid summing views that use different attribution dimensions.
- Admin may view all four tambons and central funds. Other roles require exact fund assignment plus applicable tambon scope. A tambon match alone is not fund authorization.
- Preserve void/refund history, receipt numbers, and audit events. Do not delete, regenerate, or silently reclassify financial rows.

## Recommended next implementation sequence (not implemented)

1. Add `fund_id` to the V67 levy-round read projection and carry it through mapping, after confirming the live schema and migration compatibility.
2. Add an explicit report model with one authoritative row per source transaction and fund, plus unmapped/quarantined buckets.
3. Add synthetic fixtures covering multi-fund members, central funds, unmapped fund IDs, pending/paid/voided/refunded payments, and expense status.
4. Add read-only parity checks between fund statements, consolidated totals, and the transaction ledger.
5. Only after the policy and reconciliation tests pass, separately propose runtime and database changes for approval.

## Safety boundary

No application runtime code, SQL migration, RLS/Storage policy, Edge Function deployment, Auth, secrets, financial records, receipts, Production data, Vercel Preview, or deployment was changed.
