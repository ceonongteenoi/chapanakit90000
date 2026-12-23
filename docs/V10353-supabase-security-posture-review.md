# V103.53 — Supabase Security Posture Review

Review date: 2026-12-23
Project: `yskgbuytmmwhpdgdvgzz`
Scope: read-only review of Supabase Security Advisor findings and database grants. No database, Auth, Storage, Production, or deployment changes were made.

## Findings and disposition

### 1. Backup schema RLS notices — informational / access boundary verified

The Security Advisor reports 12 `rls_enabled_no_policy` findings, all under `maintenance_backup`. These are timestamped backup tables, not application tables.

A read-only privilege check verified for every listed table:
- `anon` has no USAGE on `maintenance_backup`.
- `authenticated` has no USAGE on `maintenance_backup`.
- Neither role has SELECT or INSERT privileges on the backup tables.

Disposition: do not add permissive policies merely to silence the linter. Keep the backup schema outside the API-facing roles. Recheck after any schema/grant changes.

### 2. Admin member-fund correction RPC — intentional SECURITY DEFINER; guard present

Advisor warning:
`public.v67_admin_correct_member_fund_relationship_v2(...)` is executable by `authenticated` and is `SECURITY DEFINER`.

Read-only inspection confirmed:
- Function uses an empty `search_path` (`SET search_path TO ''`).
- It obtains the caller using `auth.uid()`.
- It obtains the caller's profile role using `private.v67_profile_role()`.
- Before idempotency replay or data access, it rejects callers unless the actor is non-null and role is exactly `admin`, using SQLSTATE `42501`.
- It validates the reason, expected old identity, target member/fund, duplicate relationship, and active-fund constraint.
- It writes a correction audit event and an idempotency ledger result in the same transaction.
- Execute privileges currently exist for `authenticated` and `postgres`.

Disposition: this appears to be an intentionally exposed Admin-only RPC with an internal authorization guard, not a function intended for every signed-in user. Do not blindly revoke `authenticated` EXECUTE: the Admin UI may rely on this RPC, and revoking it would break the correction workflow. Do not change it to SECURITY INVOKER without a privilege/dependency analysis. Recommended follow-up: add a database integration test that invokes it as a non-Admin authenticated user and confirms SQLSTATE `42501`, then as an active Admin against disposable fixture rows and confirms the audited/idempotent success path.

### 3. Leaked-password protection — warning remains open

The Advisor reports Supabase Auth leaked-password protection is disabled.

Disposition: enable through the Supabase Auth password-security settings after confirming the project's current password policy and user impact. This review did not change Auth settings. This is a dashboard-level security setting and should not be silently changed as part of a code-only PR.

## Verification notes

- The 12 backup-schema findings were mapped to the 12 timestamped backup tables.
- All 12 backup tables returned `false` for `anon`/ `authenticated` schema USAGE and SELECT/INSERT table privileges.
- The Admin RPC body and routine privileges were inspected read-only.
- No member rows, payment records, receipts, Auth users, or backup data were read or modified.

## Release boundary

- No Supabase SQL writes or migrations.
- No RLS policy changes.
- No Auth setting changes.
- No Production changes.
- No Preview or deployment.
- This document is a security disposition record, not a release approval.
