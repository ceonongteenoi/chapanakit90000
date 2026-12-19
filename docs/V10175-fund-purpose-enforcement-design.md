# V101.75 — Database-owned fund purpose enforcement design

Status: design specification only; not an implementation or migration.  
Date: 2026-12-19  
Repository: `ceonongteenoi/chapanakit90000`  
Supabase project: `yskgbuytmmwhpdgdvgzz`

## 1. Objective

Make the fund's business purpose authoritative in the database so that collection-only funds cannot be used for member enrollment, member-linked payments, or claims, even when an Admin writes directly through PostgREST or a future Sync endpoint.

The existing V101.73 browser guard remains defense in depth. It is not the authorization boundary.

## 2. Verified source/data contracts

### Fund identity

Production currently has five fund rows:

| Legacy key | Fund code | Active | Central | Current classification decision |
|---|---|---:|---:|---|
| F1 | CENTRAL | yes | yes | Requires explicit confirmation before migration mapping |
| F2 | BAN_LAO | yes | no | Requires explicit confirmation before migration mapping |
| F3 | NONG_BUA | yes | no | Requires explicit confirmation before migration mapping |
| F4 | PA_FAEK | no | no | Inactive; purpose remains unclassified until confirmed |
| F5 | LAD_BUA_KHAO | yes | no | Collection-only, based on the current business rule |

Do not infer purpose from Thai display names, `is_active`, `is_central`, or a frontend constant. `fund_code` / `legacy_id` are stable identifiers for a reviewed migration mapping, but the owner must confirm the classification of every membership fund before rollout.

Unknown purpose must fail closed for membership operations. F4 must remain inactive; this design does not reactivate it.

### Application payload

The application wizard's canonical in-memory field is `data.funds`, an array of legacy fund keys such as `F1`/ `F2`. It is stored in `v67_applications.applicant_data` JSONB. The application table has no dedicated `fund_id` column.

The existing validator rejects a selected collection-only fund, and the approval function checks the same field. Those are browser-side controls and can be bypassed by a direct INSERT/UPDATE.

A trusted database boundary must inspect every entry in `applicant_data->'funds'`, resolve each legacy key against `v67_funds.legacy_id`, and require an authoritative membership purpose. Missing, malformed, unknown, duplicate, or non-array fund lists must be rejected for submitted/approved membership applications. Draft handling must be explicitly specified; a draft must not be approvable until it passes the same validation.

### Member-fund relationships

`v67_member_funds` contains `member_id`, `fund_id`, `status`, and `joined_at`. Its unique key is `(member_id, fund_id)`. A BEFORE trigger currently verifies only that a newly inserted/reactivated fund is active; it does not verify fund purpose.

### Payments and donations

`v67_payments.member_id` is NOT NULL and `fund_id` is nullable. Its foreign keys prove that the referenced member/fund exist, not that the member is enrolled in that fund. New member-linked payment writes must be restricted to membership-purpose funds and a valid member-fund relationship under the approved arrears/payment rules.

`v70_donations` is the separate collection path. The application adapter maps donation rows to payment-like ledger entries with `memberId: null`. Collection-only F5 must remain usable through this fund-level donation/collection path. Do not redirect donations into `v67_payments` by inventing a member.

### Claims

`v67_claims` has separate `member_id` and nullable `fund_id` foreign keys. The current INSERT policy does not prove that the referenced fund is a membership fund or that the member is linked to that fund. The database must enforce both the purpose boundary and the approved eligibility relationship.

### Sync endpoint

The checked-in `supabase/functions/v70-sync/index.ts` has allowlist entries for applications, payments, claims, and member_funds. Its source uses the caller JWT for business-table writes and a service-role client for the separate operation ledger. The checked-in source itself warns that operation-ledger and business writes are not atomic.

This source review is not evidence of the currently deployed Edge Function version. Do not rely on the Sync allowlist as a replacement for PostgREST RLS and database constraints.

The current frontend source also documents that application Sync submission is intentionally blocked and no application write call is wired into the UI. That reduces the current supported UI path but does not remove direct authenticated PostgREST access.

## 3. Proposed authoritative model

Add a database-owned purpose attribute to `v67_funds`, with a constrained vocabulary such as:

- `membership`
- `collection_only`
- `unclassified`

The exact column name and rollout semantics must be finalized in the migration review. Recommended behavior:

1. New rows default to `unclassified`, never to `membership`.
2. `unclassified` is rejected by all membership write paths.
3. Only a reviewed migration maps existing fund rows to a purpose.
4. F5 / `LAD_BUA_KHAO` is explicitly mapped to `collection_only`.
5. F1, F2, F3 must each receive a confirmed classification from the business owner before the migration can be applied.
6. F4 remains inactive and unclassified until the owner explicitly decides its future role.
7. Runtime logic must query the database classification, not duplicate a static F5 list as the authority.

Do not add a permissive fallback for unknown purpose.

## 4. Enforcement layers

### A. Central predicate

Create one narrowly scoped database helper that answers whether a fund UUID is a membership-purpose fund. It should return false for missing, inactive where required, or unclassified funds; use a fixed empty search_path; expose only a boolean; and have EXECUTE privileges limited to the roles that need it.

Avoid repeating fragile fund-code literals in multiple policies.

### B. `v67_member_funds`

- Enforce membership purpose in the existing lifecycle trigger for INSERT and any UPDATE/reactivation path that changes the fund or makes the relationship active.
- Keep identity immutable except through the existing audited Admin correction command.
- Preserve inactive/ended historical links; do not retroactively delete or rewrite history.
- RLS INSERT/UPDATE policies must not grant an Admin bypass around the purpose check.

### C. `v67_payments`

- Enforce membership purpose whenever `member_id` is present (it is currently NOT NULL).
- Verify the member/fund relationship under an explicitly approved status and historical-payment rule.
- Do not make a collection-only fund valid for member-linked payments merely because the actor is Admin.
- Preserve the separate `v70_donations` path for fund-level collection.

### D. `v67_claims`

- Require a membership-purpose fund.
- Require a valid member-fund relationship and preserve the applicable historical coverage/eligibility semantics.
- Confirm whether the relationship must be active at claim creation or may be ended after the covered period; do not guess this rule in SQL.
- Admin and Registrar paths must obey the same fund-purpose boundary.

### E. `v67_applications`

- Validate every value in `applicant_data->'funds'` at the database boundary for INSERT and UPDATE.
- Resolve only canonical `legacy_id` values or an approved normalized application-fund relation; never resolve by display name.
- Reject F5, unknown values, and any collection-only or unclassified fund for submitted/approved membership applications.
- Preserve the application's current form headings and payload semantics. A normalized child relation can be considered later, but must be designed as a coordinated migration and dual-write/read transition, not an isolated schema addition.
- Do not expose raw applicant data through a generic helper or error message.

### F. Edge Function / Sync

- Retain least-privilege caller-JWT business writes.
- Do not use service-role to bypass business purpose checks.
- Make business mutation and operation-ledger completion atomic before enabling financial/application Sync writes.
- Keep the same database invariants effective when writes originate from PostgREST, Sync, admin tooling, imports, or SQL maintenance.

## 5. Migration sequence proposal (not executable yet)

1. Reconfirm the exact business classification of F1, F2, and F3 with the owner. Do not guess.
2. Create a migration with a constrained purpose column defaulting to `unclassified`.
3. Backfill only explicitly approved fund mappings. F5 is collection-only; F4 stays inactive/unclassified unless separately approved.
4. Add the central purpose predicate and database enforcement for member_funds, payments, claims, and application JSON.
5. Update RLS policies so Admin does not bypass business-purpose invariants.
6. Review existing data before validating new constraints. Do not delete or rewrite historical rows automatically.
7. Add role-scoped disposable JWT integration tests for direct PostgREST and Sync.
8. Deploy only after approval of the exact migration, Edge Function version, and rollback plan.

## 6. Mandatory test matrix

| Operation | Admin | Registrar | Treasurer |
|---|---|---|---|
| Create F5 member_funds | deny | deny | deny |
| Reactivate F5 member_funds | deny | deny | deny |
| Create member-linked F5 payment | deny | deny | deny |
| Create F5 claim | deny | deny | deny |
| Submit/approve application with F5 in `applicant_data.funds` | deny | deny | deny |
| Create membership link/payment/claim on confirmed membership fund | allow only with valid role/scope/business conditions | allow only with valid permission/scope | allow only with valid permission/scope |
| Record permitted fund-level F5 donation/collection | allow with role/scope | allow with role/scope | allow with role/scope |
| Record permitted F5 expense | allow with role/scope | allow with role/scope | allow with role/scope |

Additional cases:
- Unknown purpose and malformed legacy fund keys fail closed.
- Duplicate within the same membership fund is rejected.
- Cross-fund duplicate behavior remains warning/review only, per current business rules.
- F4 remains inactive and cannot accept new member-fund links.
- Historical payments/claims are not silently reclassified or deleted.
- RLS direct writes and Sync/API writes produce identical business-rule outcomes.
- Rejected writes create no partial operation ledger or audit event; accepted writes and append-only audit are atomic.
- Tests run against disposable data and JWTs only, never Production customer/member data.

## 7. Decisions still required before implementation

1. Confirm the purpose of F1, F2, and F3 individually. The current business description is not enough to safely infer each row's database classification.
2. Confirm whether payment of old arrears is permitted after a member-fund link becomes inactive/ended.
3. Confirm claim eligibility when a member-fund relationship is ended after the covered period.
4. Confirm whether draft applications may temporarily contain an unclassified fund, provided they cannot be submitted or approved.
5. Confirm the long-term canonical application-fund representation (JSON legacy keys vs normalized relation).

## 8. Safety boundary

This document is design-only. No migration, SQL write, RLS/grant change, RPC, Edge Function deployment, application write, data correction, Preview, or Production deployment was performed.

No PR in this series should be merged as permission to apply a Production migration. Obtain explicit approval for the exact migration and deployment steps separately.
