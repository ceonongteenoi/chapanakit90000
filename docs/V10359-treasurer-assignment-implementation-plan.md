# V103.59 — Treasurer Assignment Implementation Plan

Date: 2026-12-23
Status: implementation design only; no migration or Production change.
Basis: approved V102.22 Option B and read-only Supabase catalog/policy/FK inspection.

## 1. Approved authorization contract

A Treasurer may access a fund only when all of the following are true:
1. The caller has an active `v67_profiles` row and `app_role = 'treasurer'`.
2. The operation-specific capability is allowed by `private.v67_has_permission(...)`.
3. An active assignment exists for the caller's `user_id` and the exact canonical `v67_funds.id`.
4. The fund is active and non-central.
5. The fund's `tambon_id` equals the caller's active profile `tambon_id`.

Assignment is a hard scope boundary and must be ANDed with permissions. Permission overrides cannot bypass it. Same-tambon but unassigned, cross-tambon, central, revoked, inactive-profile and inactive-fund access all fail closed. Admin retains existing separately audited authority.

## 2. Proposed data model (names remain candidate until migration review)

Private relation candidate: `private.v67_user_fund_assignments`.
- `id uuid primary key`
- `user_id uuid not null references public.v67_profiles(user_id)`
- `fund_id uuid not null references public.v67_funds(id)`
- `is_active boolean not null default true`
- `assigned_by uuid not null`, `assigned_at timestamptz not null default now()`
- `assignment_reason text not null`
- `revoked_by uuid null`, `revoked_at timestamptz null`, `revocation_reason text null`
- partial unique index on `(user_id,fund_id) where is_active`
- indexes supporting active lookup by user and by fund.

The table must not be directly writable by `anon` or `authenticated`. The application receives no direct ability to forge assignments.

## 3. Admin grant/revoke interface

Provide narrowly scoped SECURITY DEFINER RPCs with empty search_path:
- Grant: caller must resolve to an active Admin profile; target must be an active Treasurer; fund must be active, non-central and in the target Treasurer's profile tambon; reason required.
- Revoke: active Admin only; assignment must exist; reason required; revocation effective on the next request.
- Both operations must be transactionally idempotent, serialize concurrent duplicate grants, and write immutable audit evidence including actor, target, fund, reason digest or approved reason storage, action and timestamp.
- No client-supplied role/tambon/assignment state is trusted. RPCs derive those values from current database rows and `auth.uid()`.

## 4. Server-side predicate

Create one private, stable, SECURITY DEFINER predicate accepting only a canonical fund UUID and permission key. It must:
- derive the caller from `auth.uid()`;
- verify active profile, Treasurer role and requested permission;
- join the exact active assignment to `v67_funds`;
- verify active, non-central fund and same-tambon boundary;
- return false for null, missing, revoked, inactive or mismatched values.

The predicate must use fully qualified relation names and `SET search_path = ''`. It must not accept caller-supplied user IDs, tambon IDs, role names or assignment flags. Restrict EXECUTE to the minimum API role needed for policy evaluation; do not grant table access to the assignment relation.

## 5. Policy application matrix

| Surface | Canonical fund resolution | Treasurer rule |
|---|---|---|
| `v67_funds` | row `id` | `funds.read` / `funds.update` plus assignment to row ID; Treasurer INSERT and DELETE remain denied because a newly created fund cannot already have a prior assignment. Fund creation/deletion remain Admin-only unless separately approved. |
| `v67_member_funds` | row `fund_id` | `members.read` or `funds.update` plus assignment; retain member/fund consistency. |
| `v67_levy_rounds` | row `fund_id` | existing `payments.read/create/update` capability plus assignment. |
| `v67_levy_items` | `levy_round_id -> v67_levy_rounds.fund_id` | existing payment capability plus assignment to round fund; retain member consistency. |
| `v67_payments` | row `fund_id` | existing `payments.read/create/update` capability plus assignment. Explicitly remove central-fund exception for Treasurer. |
| `v67_claims SELECT` | row `fund_id` (confirmed FK to `v67_funds.id`) | `claims.read` plus assignment. Member self-access remains separately scoped and must not expose staff-only fields. |
| `v67_claims UPDATE` | row `fund_id` | Treasurer remains denied until a distinct `claims.update` capability is approved; current policy has no such capability check. Do not widen. |
| `v67_expenses` | row `fund_id` | existing `expenses.read/create/update` capability plus assignment. |
| `v70_donations` | row `fund_id` | existing `payments.read/create/update` capability plus assignment; delete remains Admin-only. |
| `storage.objects` bucket `docs` | no safe fund key in current opaque hash path | Excluded from this migration. Current `v67_documents` has member/application/claim references but no `fund_id`; application identity is not normalized. Introduce and backfill a canonical document-to-fund mapping in a separate reviewed migration before changing Storage policies. |

All policies must preserve the Admin branch and existing Executive/Auditor/member-specific branches where appropriate. For UPDATE, both USING and WITH CHECK must enforce the predicate so rows cannot be moved into another fund. Avoid permissive OR branches that bypass assignment checks.

## 6. Important live-schema findings

- `v67_profiles.user_id` is the profile primary key; profile has one `app_role` and one `tambon_id`.
- `v67_funds` has `id`, `tambon_id`, `is_central`, `is_active`.
- `v67_claims.fund_id`, `v67_expenses.fund_id`, `v70_donations.fund_id`, `v67_payments.fund_id`, and `v67_levy_rounds.fund_id` have canonical FKs to `v67_funds.id`.
- `v67_levy_items` resolves through `levy_round_id` to `v67_levy_rounds.fund_id`.
- Current policies are tambon-wide for multiple Treasurer surfaces, not individual-assignment based. The payments UPDATE policy also explicitly accepts central funds, which conflicts with approved Option B.
- Current `v67_claims_update` policy grants Treasurer by role and tambon without an operation-specific permission check. This plan intentionally denies Treasurer claim updates pending a separate capability decision.
- Current `docs` Storage policies are bucket-and-role based. Repository object keys are content-derived opaque hashes, not fund-prefixed paths.

## 7. Required synthetic PostgreSQL regression tests

Test all of the following with synthetic profiles/funds only:
1. assigned active same-tambon Treasurer + allowed permission => allow;
2. same-tambon unassigned => deny;
3. cross-tambon assignment attempt => grant RPC rejects;
4. central fund assignment attempt => grant RPC rejects;
5. revoked assignment => deny immediately;
6. inactive Treasurer profile or inactive fund => deny;
7. permission override true without assignment => deny;
8. permission override false with assignment => deny;
9. forged client-supplied role/user/tambon/fund values => no scope expansion;
10. concurrent duplicate grant => one active row only;
11. grant/revoke require Admin and reason, produce audit evidence;
12. each child resource resolves its canonical fund through the verified FK path;
13. payment central exception is closed for Treasurer;
14. claims UPDATE remains denied for Treasurer;
15. Executive/Auditor/Admin/member self-service paths retain only their prior intended scope.

## 8. Safe rollout sequence

1. Finish PR #315 CI and review all diffs.
2. Implement the assignment relation, RPCs and helper predicate in a separate repository branch only.
3. Add disposable PostgreSQL schema/policy tests and test all operation matrices.
4. Review grants, SECURITY DEFINER ownership/search_path, policy OR composition, query plans and audit behavior.
5. Reconcile repository migrations with Production migration history and deployed Edge Function drift.
6. Obtain explicit approval before any Supabase migration/RLS/Auth/Storage change, Preview, merge or deployment.
7. Keep Storage document mapping and payment-proof permission matrix as separate release gates.

## 9. Non-actions and release gates

This file is a design/implementation plan only. No Production rows were queried, no Storage object names were read, and no Supabase writes were made. No migration, RLS, Auth, Storage, Edge Function, Preview, merge or deployment was performed. Payment-proof access remains gated. Claims UPDATE, Collector scope, multi-tambon Treasurer, and document Storage access remain excluded unless separately approved.
