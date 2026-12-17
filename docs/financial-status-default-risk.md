# Financial status default risk — Production review

**Reviewed:** 2026-12-16  
**Branch:** `fix/admin-intelligence-content-range-semantics`  
**Status:** documented remediation requirement; no Production changes made.

## Verified database defaults

A read-only inspection of `information_schema.columns` in the connected Production project confirmed:

| Table | Column | Current database default | Risk |
|---|---|---|---|
| `v67_payments` | `payment_status` | `'paid'::text` | Inserts that omit the status can appear as received money. |
| `v70_donations` | `payment_status` | `'paid'::text` | Inserts that omit the status can appear as received money. |

Both columns are NOT NULL. `v67_payments` also constrains status to pending/paid/voided/refunded. The donation table's inspected check constraints did not show an equivalent status constraint.

## Source-only mitigation already committed

The repository's `supabase/functions/v70-sync/index.ts` now explicitly sets omitted payment and donation insert statuses to `pending`. The source-baseline test asserts:
- there are zero implicit `paid` defaults in the Sync source;
- exactly two omitted-status defaults are `pending`.

This protects writes that pass through this repository's Sync source **only after that source is separately deployed**. The deployed Production Edge Function has not been changed.

## Frontend write-path finding

The inspected `index.html` contains a prepared `v70SyncRequest` transport, but its only occurrence is the function declaration; no business-form call site invokes it. The V67 adapter is labelled read-only. Therefore, the repository does not currently demonstrate an active normalized financial write path from its forms.

This is not proof that no other client, SQL job, integration, or privileged operator can write to these tables.

## Required remediation before enabling financial writes

1. Inventory every writer (frontend, Edge Functions, RPCs, scheduled jobs, imports, and admin tooling).
2. In a disposable Supabase environment, change the database defaults for both status columns to `pending`, then test omitted-status inserts through every permitted writer.
3. Verify all existing settled/unsettled/refunded reporting continues to classify rows correctly. Do not rewrite existing rows as part of this default change.
4. Add/verify a database constraint for the donation status domain after confirming all legitimate historical values.
5. Confirm receipts are not printed and income is not recognized until payment status is explicitly confirmed as `paid`.
6. Deploy the approved migration and Edge Function in a controlled sequence only after staging tests and explicit Production authorization.

## Safety boundary

- No SQL DDL or DML was run.
- No member, payment, donation, expense, or receipt data was read or changed for this review.
- No Supabase schema, function, role, grant, or RLS policy was changed.
- No Preview, Merge, or Deploy was performed.
- This document is a risk record and rollout checklist, not approval to change Production.
