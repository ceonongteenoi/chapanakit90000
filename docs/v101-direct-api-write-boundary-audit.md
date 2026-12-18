# V101.28 — Direct API Write Boundary Audit

Status: source-level audit and regression assertions only. No migration or policy has been applied.

## Purpose

Verify whether authenticated PostgREST table writes can change workflow, financial, identity, or approval fields without using a trusted command that binds authorization, approval, idempotency, audit, and the business mutation in one transaction.

## Evidence reviewed

- `supabase/migrations/20261129150434_v67_core_schema_and_rls.sql`
- `supabase/migrations/20261129150551_v67_security_scope_audit_and_auth_triggers.sql`
- `supabase/migrations/20261216031204_v10115_approval_guard_admin_takeover_audit_v2.sql`
- `supabase/migrations/20261216032056_v10116_lock_audit_client_insert.sql`
- `supabase/migrations/20261216032214_v10117_restrict_audit_trigger_function_execution.sql`

The core migration grants authenticated users table-level SELECT, INSERT, UPDATE, and DELETE on the listed operational tables. RLS policies constrain rows and roles, but PostgreSQL table-level UPDATE grants are not column-level workflow controls. The row audit trigger records updates; it does not itself reject unauthorized field transitions.

## Direct-write exposure matrix

| Table | Current UPDATE gate (source evidence) | Fields requiring trusted-command protection |
|---|---|---|
| `v67_payments` | Admin/Treasurer role plus `payments.update`; row policy is not a column allowlist | `payment_status`, `amount`, `fund_id`, `member_id`, `receipt_no`, void/refund attribution and timestamps |
| `v67_expenses` | Admin/Treasurer via broad manage policy | `status`, `amount`, `fund_id`, `claim_id`, `approved_by`, `paid_by` |
| `v67_claims` | Admin/Executive/Treasurer via broad update policy | `claim_status`, approved amount, member/fund/tambon identity, approval/payment timestamps |
| `v67_applications` | Permission + Admin/tambon row scope | `status`, applicant identity, tambon and any future fund association |
| `v67_approval_requests` | `approvals.decide` row policy plus dedicated trigger guards | approved request identity/action/status and binding to the exact business payload/version |
| `v67_members` | `members.update` plus Admin/tambon row scope | ID-card identity hashes/ciphertext, member code, tambon and membership status |
| `v67_funds` | Admin/Treasurer broad manage policy | fund identity, active/central flags, coverage and opening balance |
| `v67_profiles` | Admin broad manage policy | role, active state, tambon, member link and permission overrides |

This matrix identifies **potential direct-write paths**, not proof that every listed column is currently exploitable by every role. RLS predicates, triggers, constraints, and table grants must be evaluated together. The existing approval trigger has meaningful safeguards, but it does not establish that every financial row update is atomically coupled to a matching approval.

## Required boundary before enabling writes

1. Revoke authenticated direct UPDATE on protected columns (or use a rigorously reviewed equivalent) so a caller cannot bypass the command API. Do not rely on a SECURITY INVOKER RPC while direct table UPDATE remains available.
2. Keep ordinary read access separate from command execution. A command must derive actor identity from `auth.uid()`, verify an active profile, effective permission, target row, fund/tambon scope, and valid prior state on the server.
3. Bind any required approval to the exact entity, action, canonical payload hash, and expected version. Consume it once in the same database transaction as the business transition.
4. Preserve separation of duties and the approved Admin authority model. Admin may have broad operational authority, but cannot bypass immutable audit, idempotency, scope validation, or configured self-approval restrictions.
5. Use existing row-audit triggers in the same transaction. Do not add duplicate audit writes; any audit-trigger failure must roll back the business mutation.
6. Test direct PostgREST UPDATE attempts for each protected column, not only calls to the intended RPC. Test allowed metadata updates separately.
7. Keep payment/donation receipt allocation disabled until the fund-specific numbering policy is approved. Never renumber historical receipts.
8. Keep welfare-fund behavior collection-only. Do not infer application or membership eligibility from a fund name or sample data.

## Test and deployment limits

The accompanying Node tests assert source-level migration facts and the presence of the required boundary design. They are not PostgreSQL integration tests and do not prove live PostgREST behavior. A disposable, no-cost PostgreSQL environment with the required Supabase roles and extensions is needed for runtime privilege/RLS tests. Do not create a paid environment or experiment against Production.

No SQL migration, RLS change, Supabase write, Edge Function deployment, Preview deployment, Production deployment, or merge is included in this work.
