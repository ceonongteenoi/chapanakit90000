# V101.98 — Duplicate Prevention Preflight: Legacy Status & Fund Reconciliation

## Scope and safety
Repository-only planning artifact. This change does not alter Supabase schema, RLS, Auth, Edge Functions, frontend behavior, member/application rows, Vercel, or Production. No migration, deployment, Preview, or merge is authorized by this work item.

## Read-only production findings (2026-12-19)
Aggregate-only queries were run against the existing legacy `public.kv` records. No applicant names, national ID values, addresses, or other row-level PII were returned or copied into this document.

- Legacy `members`: 460 rows.
- Legacy `apps`: 48 rows.
- Legacy `pays`: 6,712 rows.
- Valid-length normalized ID-card values were present for all 48 legacy application rows; this is a shape/count check only, not a checksum or identity verification.
- No duplicate 13-digit identity groups were found among the 460 legacy member records in the aggregate check. This is not proof that the records are all correctly identified.
- Legacy application status counts: approved 30, pending 18, draft 4, rejected 2, returned 2, withdrawn 2 (total 48).
- Legacy application fund references: F1 44, F2 6, F3 4, distributed across application statuses; a single application may reference one fund in the current legacy payload.
- Production fund catalog currently identifies F1 as CENTRAL (active), F2 as BAN_LAO (active), F3 as NONG_BUA (active), F4 as PA_FAEK (inactive), and F5 as LAD_BUA_KHAO (active, welfare/collection-only). These catalog facts do not establish approval of every application form or all historical fund mappings.

## Critical compatibility issue
The legacy application status `returned` exists in 2 rows, but the current V67 `v67_applications.status` check constraint (from the reviewed core migration) allows only `draft`, `submitted`, `under_review`, `approved`, `rejected`, and `cancelled`. It does not allow `returned` or `withdrawn`.

Do not coerce `returned` to `rejected`, `cancelled`, `draft`, or another state during migration. Preserve the original legacy status in an auditable source field or a formally approved status mapping. Until an owner-approved rule exists, treat `returned` as a review-required state; it must not silently become eligible for a new same-fund application.

The `withdrawn` legacy state has the same compatibility gap and must be preserved/reconciled explicitly rather than silently remapped.

## Duplicate decision model
The existing V101.23 contract proposes `submitted`, `under_review`, and `approved` as blocking statuses; `draft` does not block; `rejected` and `cancelled` do not block subject to an auditable resubmission process. This remains a proposal, not a production rule.

For legacy `returned` and `withdrawn` rows:
- place the record in a reconciliation/review queue;
- do not infer whether the applicant may resubmit;
- do not silently drop it from duplicate checks;
- do not automatically block forever without the business owner's approved policy;
- keep application writes disabled until a documented status mapping and resubmission policy are approved.

## Next implementation gates
1. Confirm the approved application form and eligibility mapping for each fund; never infer fund_id from tambon, prototype UI labels, or member-number prefixes.
2. Define a lossless legacy status mapping for `pending`, `returned`, `withdrawn`, and any other legacy-only values.
3. Design the server-only keyed HMAC identity token, key versioning/rotation, transaction lock, idempotency, audit and privacy boundary.
4. Build isolated synthetic integration tests for same-fund block, cross-fund warning, concurrency, and every legacy status.
5. Reconcile all 48 legacy applications and 460 members with source evidence before any backfill or uniqueness constraint.
6. Keep Production application writes disabled until all release gates in V101.23 pass.

## Required tests to add before a schema migration
- Every legacy status is preserved or mapped by an explicit approved mapping; unknown values fail closed.
- `returned` and `withdrawn` cannot be silently normalized to an allowed V67 status.
- A review-required legacy row produces a non-disclosing review outcome, not an accidental allow.
- F5 is rejected as an application target even though it is active in the fund catalog.
- Inactive F4 is rejected for new applications unless a separately approved activation and eligibility record exists.
- Same identity + same eligible fund + blocking status yields one stable duplicate conflict.
- Same identity + different eligible fund yields only a minimal cross-fund warning.
- Concurrent submissions for the same identity/fund produce at most one blocking application.
- No raw national ID or HMAC token is returned, logged, stored in browser state, or included in audit metadata.
