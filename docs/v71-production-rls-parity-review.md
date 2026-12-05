# V71 Production RLS Parity Review

**Date:** 2026-12-04  
**Scope:** Read-only inspection of Supabase Production authorization metadata, compared with the Neon-derived V71 harness evidence.  
**Decision:** Review evidence only. No Production SQL, data, Auth configuration, or deployed function was changed.

## Executive result

Supabase Production currently has **25/25 public tables with RLS enabled**. The active authorization model is more detailed than the provisional Neon harness: it combines role checks, permission keys, active-profile checks, member ownership, and tambon boundaries. The harness is useful evidence that the test mechanisms work, but it is **not yet a policy-parity staging environment**.

The current PR must remain Draft. Do not apply the migration or deploy the sync function from this review alone.

## Production policy inventory

Read-only catalog query: `pg_policies`, `pg_class`, and `information_schema.role_table_grants`.

| Table | Production policies | Important boundary |
|---|---:|---|
| `v67_members` | 4 | Member self-read; staff read/write by permission and tambon; delete admin-only |
| `v67_profiles` | 4 | User self-read; admin/executive read; profile writes admin-only |
| `v67_tambons` | 4 | Read is global; writes admin-only |
| `v67_funds` | 4 | Admin/executive/auditor read all; treasurer scoped to own tambon and non-central funds |
| `v67_payments` | 3 | Member self-read; staff access constrained by member tambon and fund relationship |
| `v67_claims` | 3 | Member self-read; staff access by role, permission, and tambon |
| `v67_expenses` | 4 | Treasurer limited to own-tambon non-central fund; global roles read |
| `v67_applications` | 3 | Create/update require permission and own tambon unless admin; global roles read |
| `v67_member_funds` | 4 | Member self-read; treasurer writes require both member and non-central fund to match tambon |
| `v67_member_beneficiaries` | 4 | Member self-read; registrar writes scoped to member tambon; delete admin-only |
| `v67_claim_beneficiaries` | 4 | Access inherited through parent claim; member can read own claim beneficiaries |
| `v67_documents` | 3 | Member self-read; staff access tied to parent member/application/claim and tambon |
| `v67_approval_requests` | 3 | Read by global roles, requester, or assignee; insert binds requester to `auth.uid()` |
| `v67_audit_events` | 1 | Read-only policy for admin and auditor; no client write policy |
| `v67_member_requests` | 3 | Member creates own request; staff reads/updates requests within their tambon |
| `v70_donations` | 4 | Treasurer writes only to own-tambon non-central funds; admin has broader control |
| `v70_sync_operations` | 1 | Explicit deny policy for anon/authenticated; service role owns ledger access |
| `v67_notification_outbox` | 2 | Recipient user/member can read and update own notification; admin can read |
| `v67_app_settings` | 3 | Any active profile can read; admin-only insert/update |

Other production policy-bearing tables include `kv`, `v67_levy_items`, `v67_levy_rounds`, `v67_member_portal_credentials`, `v67_member_portal_events`, and `v67_member_portal_sessions`. The portal credential/event/session tables are not included in the current 17-table harness coverage and must not be silently omitted from a full schema parity review.

## Authorization helpers

The inspected helpers are in the non-exposed `private` schema:

- `private.v67_profile_role()`
- `private.v67_profile_tambon()`
- `private.v67_profile_member()`
- `private.v67_has_permission(permission_key)`
- `private.v67_audit_row()`

The four profile/permission helpers are SECURITY DEFINER with an empty pinned search_path. They read the active profile for `auth.uid()`. `v67_has_permission` supports boolean permission overrides and otherwise applies role defaults for admin, executive, treasurer, registrar, collector, auditor, and member. The `private` schema has USAGE for `authenticated`, not for `anon`; do not copy these helper functions into an exposed schema.

## Material parity differences and security findings

### 1. Audit visibility differs

Production `v67_audit_events` SELECT policy permits **admin and auditor** only. The Neon harness report records audit visibility for **admin, executive, and auditor**. That is a concrete mismatch. Unless the product owner explicitly approves a change, update the harness expectation to deny executive audit-stream reads.

### 2. Audit table ACL is broader than its row policy

Production grants `authenticated` SELECT, INSERT, UPDATE, and DELETE at table level on `v67_audit_events`, while the only permissive RLS policy is SELECT for admin/auditor. RLS currently prevents client writes because there are no INSERT/UPDATE/DELETE policies, and the immutable-audit trigger is a separate safeguard. However, the broad table ACL is unnecessary defense-in-depth exposure. A future, separately tested hardening migration should consider revoking authenticated INSERT/UPDATE/DELETE while preserving SELECT, and must verify that trigger writes continue to work under the trigger function owner. **No GRANT/REVOKE was executed.**

### 3. Broad authenticated DML grants rely on RLS

Many business tables grant authenticated table-level INSERT/UPDATE/DELETE, with row access constrained by RLS. This is the current architecture, not proof of a vulnerability by itself. Preserve exact row policies and verify UPDATE `USING` plus `WITH CHECK` predicates during parity tests. Do not simplify these to role-only checks.

### 4. The Neon harness does not cover all production tables or profile variants

The harness report covers 17 tables, whereas Production has 25 public tables. It also uses simulated JWT claims and role switching, not real Supabase Auth. It does not exhaust all four tambons, inactive profiles, permission overrides, or the complete approval/document/member-portal surface.

### 5. The audit migration is narrowly scoped

Migration `20261204000100_v71_audit_sync_entity_coverage.sql` replaces `private.v67_audit_row()` and adds triggers only for `v67_member_funds`, `v67_member_beneficiaries`, and `v70_donations`. It does not implement atomic sync, change RLS policies, tighten table grants, or deliver backup/restore. The audit function is SECURITY DEFINER and reads parent member/fund rows to resolve tambon attribution; this privileged read path needs an owner/privilege review and DELETE/UPDATE relationship-change tests in compatible staging.

## Required next tests before release

1. Rebuild the disposable Neon harness from a schema/policy snapshot that matches all 25 Production public tables, including table grants, helper functions, trigger state, and indexes. Do not use the current dev-derived policy set as if it were production parity.
2. Test all actual role types: admin, executive, treasurer, registrar, collector, auditor, member; include active/inactive accounts and permission overrides.
3. Test each of the four tambons, cross-tambon attempts, member self-access, central-fund visibility, payment-to-member/fund matching, documents linked to each parent type, approval requester/assignee boundaries, notification recipient isolation, and member portal isolation.
4. Correct the harness audit SELECT expectation to match Production (admin/auditor only), unless a separately approved product change says otherwise.
5. Add a staging-only test for the proposed audit table ACL hardening; verify normal trigger inserts and immutable behavior still work.
6. Run actual transaction rollback tests when audit insertion fails, and verify no business row survives without its audit event.
7. Complete atomic idempotency, concurrent duplicate, pending-operation reconciliation, receipt lifecycle, journal posting, backup/restore, and restore-integrity tests.
8. Run Supabase security/performance advisors and review leaked-password protection before any production release.

## Release status

- Production inspection: **read-only complete for the policy/grant/helper inventory above**.
- Neon RLS harness: **partial pass, not policy parity**.
- Audit coverage migration: **committed to PR only; not applied**.
- Atomic sync: **design gate remains open; no implementation approval**.
- Production data and deployed Edge Functions: **untouched**.
- PR #5: **keep Draft; do not merge or deploy**.
