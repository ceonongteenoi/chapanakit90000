# V101.93 — Explicit fund assignment model contract

Status: design contract and source tests only. This does not create an assignment table or change authorization.

## Problem statement

The reviewed V67 profile model carries one `tambon_id` and one role, while funds carry their own `tambon_id` and `is_central` attributes. A tambon match is not an explicit grant to every fund in that tambon. Payment proof and other financial operations therefore need an independently verifiable fund assignment for non-Admin staff.

## Recommended candidate model

Evaluate a dedicated relation, tentatively `v67_profile_fund_assignments`, with:
- immutable UUID primary key;
- `profile_user_id` FK to the profile identity;
- `fund_id` FK to the exact fund;
- assignment class or capability scope (for example, Treasurer versus Collector) only if the application genuinely needs role-specific grants;
- `valid_from`, nullable `valid_until`, `is_active` or a single well-defined lifecycle status;
- `created_at`, `created_by`, and a reason/reference for administrative changes.

Avoid storing a comma-separated fund list or a JSON array as the authorization source. A relational row permits uniqueness, effective dating, revocation, indexing, and auditable history. The candidate name and columns are not final schema.

## Authorization invariants

1. Non-Admin access requires the relevant role permission AND an active assignment to the exact `fund_id` AND applicable tambon/member scope.
2. Same-tambon funds remain distinct: assignment to Fund A never implies Fund B.
3. Central funds require an explicit assignment; central status is not a bypass.
4. Null `fund_id`, missing assignment, inactive assignment, inactive fund, invalid date range, or mismatched tambon fail closed for non-Admin.
5. Admin retains broad authority across all four tambons and central funds. Cross-scope correction or destructive actions require a reason and audit record.
6. The same predicate must govern payment metadata, proof upload/finalization, signed download, replacement, archive, and any export path. UI visibility is not authorization.
7. Assignment changes are audited. Revocation affects new access immediately; historical evidence remains retained according to payment retention policy.

## Temporal semantics

Recommended default for review: effective-dated assignments. At operation time, require `valid_from <= now` and (`valid_until IS NULL OR now < valid_until`) and active status. Do not silently grant historical access merely because an assignment exists today. Historical audit/report access needs a separately defined policy and should not be inferred from current assignment.

Do not hard-delete assignment history. End/revoke an assignment with actor, timestamp, and reason. Prevent overlapping active rows for the same profile/fund/assignment class unless a deliberate rule allows them.

## Role separation

- Treasurer: financial operations only for explicitly assigned funds and permitted finance actions.
- Collector: collection/receipt operations only for explicitly assigned funds; `fin.receive` alone is not a fund assignment or proof-download grant.
- Registrar: application/document scope remains governed by the relevant application/member parent rules; do not grant financial proof access merely because a tambon matches.
- Executive/Auditor: read scope must be decided explicitly; do not assume global access or inherit Treasurer assignment.
- Member: own-record access only where the feature is explicitly enabled.
- Admin: all-fund/all-tambon authority, with reason/audit for exceptional corrections and destructive lifecycle actions.

## Runtime acceptance tests required before implementation

Use a disposable Supabase environment with real JWT/PostgREST/Storage paths and synthetic records:
- Fund A and Fund B share one tambon; a Treasurer assigned only to A is denied B.
- Collector assigned to A cannot access B and cannot download proof without a separately granted read capability.
- Central fund requires explicit assignment.
- Null fund_id, missing/inactive/expired assignment, inactive fund, and tambon mismatch deny.
- Assignment start/end boundaries are tested at exact timestamps.
- Reassignment and revocation do not rewrite historical payment ownership or erase audit history.
- Admin can perform cross-fund correction with mandatory reason and audit.
- Metadata SELECT, upload, finalization, signed download, replacement, and export enforce identical payment-derived scope.
- Concurrent assignment revocation and proof operation have deterministic transaction semantics.
- Legacy payment proof rendering and receipt compatibility remain intact.

## Decisions intentionally not assumed

- Whether Treasurer and Collector share one assignment table with a role discriminator or use separate assignment capabilities.
- Whether local staff may be assigned to central funds.
- Whether Executive/Auditor receive global, tambon, or fund-scoped read access.
- Whether null-fund legacy payments should be repaired, quarantined, or handled by a narrowly defined exception.
- Whether reassignment should preserve a historical read-only grant for previous transactions.

## Safety boundary

No SQL migration, RLS/Storage policy, application code, Auth setting, secret, Edge Function, Storage object, Production data, Vercel Preview, or deployment is changed by this design contract.