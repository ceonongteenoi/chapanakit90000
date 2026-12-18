# V101.49 — Three-Fund Operating Model

## Confirmed operating rule

The operating model confirmed by the project owner is exactly three funds:

- Two funds support membership/application workflows.
- One fund is collection-only. It must not expose member enrollment, application, eligibility, beneficiary, or claim workflows.

The collection-only fund is the Lat Bua Khao Welfare Fund (กองทุนสวัสดิการลาดบัวขาว).

The exact authoritative identities (database `fund_id` / `legacy_id`) of the two membership funds are not yet confirmed in this document. Do not infer them from old prototype labels, tambon names, or the current seed migration.

## Existing database discrepancy

Earlier read-only inspection and repository migrations described five fund records, including CENTRAL, BAN_LAO, PA_FAEK, NONG_BUA, and LAD_BUA_KHAO. This conflicts with the current owner-confirmed operating count of three.

This is a reconciliation issue, not permission to delete, merge, deactivate, rename, or rewrite any database row. Preserve all financial and membership history until an authoritative fund register and identifier mapping are verified.

## Required application behavior

- Membership/application workflows must be available only for the two confirmed membership funds.
- The collection-only welfare fund may record and report collections and related expenses as authorized, but must not be treated as a membership fund.
- Duplicate-member rules apply only between the two membership funds: a duplicate within the same fund is blocked; a match across the two membership funds is a warning/review condition, not an automatic rejection.
- The collection-only fund is excluded from member duplicate checks and application eligibility.
- Reports must distinguish membership operations from collection-only financial activity.
- A missing or unresolved fund mapping must fail closed; never default a transaction or member to a placeholder fund.

## Before changing production mappings

1. Obtain the authoritative current register for all three funds, including stable database identifiers and effective dates.
2. Map every existing fund row and every historical payment/donation/expense/application/member-fund record to that register.
3. Produce a read-only reconciliation report showing matched, unmatched, duplicate, and historical-only rows.
4. Obtain explicit approval for any proposed status or mapping change.
5. Use a reviewed, reversible, non-destructive migration; do not renumber receipts or rewrite historical transactions.

## Release boundary

This document changes no application behavior, database schema, RLS, Auth, Storage, Edge Functions, or live data. No Preview, Production deployment, or merge is included. The operating model may be implemented only after the two membership-fund identifiers are authoritatively verified.
