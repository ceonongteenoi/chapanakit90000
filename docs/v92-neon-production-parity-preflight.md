# V92 Neon Production-Parity Preflight

**Date:** 2026-12-09  
**Target:** Neon project `chapanakit-v70-dev`, branch `v92-sync-staging` (`br-lucky-brook-bi09h3jn`)  
**Decision:** **BLOCKED — this branch is not a Supabase Production-parity staging database.**

## What was added

- `neon/tests/v92_production_parity_preflight.sql`
- The query is a read-only `SELECT`; it does not require an extension, create objects, or read business-row values.
- It compares the 25-table Production catalog baseline against the staging branch:
  - expected and actual public table counts;
  - missing and extra tables;
  - RLS enabled state;
  - FORCE RLS state;
  - policy counts.
- A matching policy count is only a coarse check. This preflight does **not** prove policy-expression parity, grants/ACL parity, helper-function parity, trigger parity, or behavioral authorization.

## Executed result

The query was run against `v92-sync-staging` and returned 39 diagnostic rows:

| Check | Result |
|---|---:|
| Expected Production public tables | 25 |
| Actual staging public tables | 38 |
| Missing Production tables | 1 |
| Extra staging tables | 13 |
| Expected tables with RLS disabled | 24 |
| Expected tables with zero policies | 24 |
| Expected tables matching the basic RLS/count baseline | 0 |

The missing table is `kv`. The 13 extra tables are:

- `schema_migrations`
- `v70_audit_events`
- `v70_dev_access`
- `v70_dev_user_fund_scopes`
- `v70_dev_user_tambon_scopes`
- `v70_journal_entries`
- `v70_journal_lines`
- `v70_period_closes`
- `v70_receipt_batches`
- `v70_receipt_items`
- `v71_duplicate_review_activity`
- `v71_duplicate_review_cases`
- `v71_duplicate_review_notes`
- `v71_duplicate_review_user_scopes`

**Correction:** the list above contains 14 names; the query's actual extra-table count is 13. Re-run the inventory query before using this document as a release artifact.

All 24 present Production-baseline tables other than `kv` have RLS disabled and zero policies in this staging branch. `v70_sync_operations` is among them, so its expected deny boundary is absent here.

## Extension-dependent parity scripts

The existing V71 policy and ACL manifest scripts were attempted read-only on this branch. Both stopped before their assertions because the branch has no `extensions` schema (`schema "extensions" does not exist`). No extension was installed and no schema was changed.

The extension-free preflight above provides the basic inventory/RLS evidence without modifying the branch. It does not replace the full V71 policy and ACL digest checks.

## Safety and release decision

- No Supabase Production schema, data, Auth configuration, RLS policy, or Edge Function was changed.
- No Neon business rows, schema objects, policies, or grants were changed.
- No production member, payment, or financial data was copied.
- Do not enable Auto Sync, business writes, or production cutover on this branch.
- Do not copy the experimental V71 harness policies onto this branch as a substitute for exact Production policy parity.

## Required next gate

1. Build a disposable Supabase-compatible schema baseline from reviewed schema-only artifacts, with no real member or financial data.
2. Recreate the `private` authorization helpers, grants, constraints, indexes, triggers, and all 25 Production tables.
3. Run the exact policy and ACL digest assertions, then behavioral tests for all seven roles and all four tambons.
4. Verify audit rollback/immutability and atomic idempotency/recovery before any write API is enabled.
5. Only then consider wiring the frontend to a normalized backend.

This report is a staging diagnostic, not an authorization to deploy or enable writes.
