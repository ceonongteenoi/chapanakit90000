# Production RLS policy parity test matrix

Status: derived from a read-only inspection of the connected Production catalog on 2026-12-16. This is a test specification only; it is not an authorization migration and does not alter Production.

## Scope and verified policy behavior

All policies below target the PostgreSQL role `authenticated`. The predicates are evaluated using the live `private.v67_profile_role()`, `private.v67_profile_tambon()`, `private.v67_profile_member()`, and `private.v67_has_permission()` helpers.

| Table | Operation | Current allow condition | Security consequence |
|---|---|---|---|
| `v67_members` | DELETE | Admin only | Parent deletion can cascade into member funds, beneficiaries, documents, credentials, sessions, requests and notification outbox. |
| `v67_member_funds` | DELETE | Admin, or Treasurer with `funds.update`, member in caller tambon, and non-central fund in caller tambon | Membership link can be permanently removed. |
| `v67_member_beneficiaries` | DELETE | Admin only | Beneficiary row can be permanently removed. |
| `v67_expenses` | DELETE | Admin, or Treasurer with `expenses.update` for a non-central fund in caller tambon | Financial record can be permanently removed; current audit trigger is row-based and should be tested for DELETE event capture. |
| `v67_funds` | DELETE | Admin, or Treasurer with `funds.update` for own-tambon non-central fund | Fund deletion may affect references and history; dependency behavior must be reviewed before changing policy. |
| `v70_donations` | DELETE | Admin only | Donation row can be permanently removed. |
| `v67_payments` | DELETE | No DELETE policy found | Authenticated direct DELETE should be denied by RLS. |

Audit trigger inventory from the same inspection:
- Present: `v67_members`, `v67_payments`, `v67_expenses` via `private.v67_audit_row()`.
- Not present in inspected trigger inventory: `v67_member_funds`, `v67_member_beneficiaries`, `v70_donations`, `v67_funds`.
- Do not assume cascaded child deletes are separately audited merely because the parent has an audit trigger.

## Required positive/negative test vectors

Use disposable test identities and fixtures only. Never seed or mutate Production to run this matrix.

| ID | Role and effective permission | Record scope / condition | Operation | Expected |
|---|---|---|---|---|
| M-01 | Admin | Any member | DELETE member | Allowed by current policy; target behavior should become audited archive/disable, not hard delete. |
| M-02 | Registrar with `members.update` | Own-tambon member | UPDATE member | Allowed by current policy. |
| M-03 | Registrar with `members.update` | Other-tambon member | UPDATE member | Denied / zero rows. |
| MF-01 | Admin | Any member-fund link | DELETE link | Allowed by current policy; Sync route is now blocked in branch source. |
| MF-02 | Treasurer with `funds.update` | Own-tambon member + own-tambon non-central fund | DELETE link | Allowed by current policy. |
| MF-03 | Treasurer with `funds.update` | Other-tambon member | DELETE link | Denied. |
| MF-04 | Treasurer with `funds.update` | Central fund | DELETE link | Denied. |
| MF-05 | Treasurer without `funds.update` | Otherwise in-scope link | DELETE link | Denied. |
| B-01 | Admin | Any beneficiary | DELETE beneficiary | Allowed by current policy; Sync route is now blocked in branch source. |
| B-02 | Registrar with `members.update` | Own-tambon beneficiary | UPDATE beneficiary | Allowed by current policy. |
| B-03 | Registrar with `members.update` | Other-tambon beneficiary | UPDATE beneficiary | Denied / zero rows. |
| E-01 | Admin | Any expense | DELETE expense | Allowed by current policy; must be replaced by controlled void/archive workflow. |
| E-02 | Treasurer with `expenses.update` | Own-tambon non-central expense | DELETE expense | Allowed by current policy. |
| E-03 | Treasurer with `expenses.update` | Central or other-tambon expense | DELETE expense | Denied. |
| E-04 | Treasurer without `expenses.update` | Own-tambon non-central expense | DELETE expense | Denied. |
| F-01 | Admin | Any fund | DELETE fund | Allowed by current policy; dependency and historical integrity must be protected. |
| F-02 | Treasurer with `funds.update` | Own-tambon non-central fund | DELETE fund | Allowed by current policy. |
| F-03 | Treasurer with `funds.update` | Central or other-tambon fund | DELETE fund | Denied. |
| D-01 | Admin | Any donation | DELETE donation | Allowed by current policy; replace with audited void/reversal if business rules permit. |
| D-02 | Treasurer with `payments.update` | Own-tambon non-central donation | DELETE donation | Denied (DELETE policy is Admin only). |
| P-01 | Admin | Any payment | DELETE payment | Denied by absence of DELETE policy. |
| P-02 | Treasurer with `payments.update` | Own-tambon payment | DELETE payment | Denied by absence of DELETE policy. |

## Cross-cutting authorization checks

1. For each UPDATE case, test both row visibility (SELECT policy) and row mutation (USING plus WITH CHECK). Verify an attempted tambon/member/fund reassignment is rejected.
2. Test users with a role but without the relevant permission override, and users whose permission override explicitly grants or denies it. The live helper is authoritative; role labels alone are not.
3. Test self-member visibility separately from staff access; member self-read is not permission to mutate related financial rows.
4. Test central-fund and non-central-fund paths separately. Never infer a fund's tambon from its name.
5. Verify every denied mutation leaves both business data and audit ledger unchanged.
6. Verify every allowed mutation produces the intended audit event with the authenticated actor, correct before/after values, and no caller-controlled actor attribution.
7. For parent-member deletion, explicitly assert the effect on every FK dependency listed below; do not test only the parent row.

## Parent-member cascade dependency inventory

Live catalog showed these foreign keys referencing `v67_members(id)`:

- ON DELETE CASCADE: `v67_documents`, `v67_member_beneficiaries`, `v67_member_funds`, `v67_member_portal_credentials`, `v67_member_portal_sessions`, `v67_member_requests`, `v67_notification_outbox`.
- NO ACTION / default behavior: `v67_applications`, `v67_claims`, `v67_levy_items`, `v67_member_portal_events`, `v67_payments`.
- ON DELETE SET NULL: `v67_profiles.member_id`.

A hard delete may therefore either cascade-delete related records or fail due to dependent rows. Neither outcome is a suitable routine member lifecycle. The intended replacement needs an explicit inactive/archived lifecycle with preserved financial history, and must be designed against actual application queries and constraints.

## Remediation sequence

1. Keep the branch-level Sync hard-delete block in place.
2. Design a member lifecycle state and audited archive/restore rules; do not invent a column until current schema and application consumers are mapped.
3. Design expense void/reversal semantics and fund deactivation semantics separately; they are not interchangeable with deletion.
4. Add audit coverage for donations, member-fund links, beneficiaries and funds, including attribution and cascade behavior.
5. Create a disposable Supabase integration environment and run every vector above with real JWTs and role/permission fixtures.
6. Only after tests and advisor review, prepare a reviewed migration and deployment plan. No Production change is authorized by this document.

## Explicit safety boundary

- Production was inspected read-only for this matrix.
- No Production table, row, role, grant, RLS policy, trigger, function, or schema was changed.
- This matrix does not itself close direct-table DELETE policies.
- The repository Edge Function source change does not alter the currently deployed Edge Function.
- No Preview, Merge, or Deploy was performed.
