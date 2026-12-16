# Atomic executor-role RLS parity matrix

Status: read-only Production inspection and design artifact only. No database objects or grants were changed.

Inspection date: 2026-12-16
Branch: `fix/admin-intelligence-content-range-semantics`

## Purpose

This document records the actual row-level policies and SQL privileges that an isolated atomic-sync executor prototype must preserve. It is not a migration and must not be applied to Production.

## Critical implementation correction

The proposed executor role does not automatically inherit policies granted to `authenticated`. PostgreSQL evaluates RLS policies against the effective role used by the SECURITY DEFINER function. Therefore, any new executor policy must be explicitly scoped to that executor role.

Further, several existing policy expressions query `v67_members` and `v67_funds` in subqueries. A dedicated executor role will need narrowly scoped SELECT privileges and compatible SELECT policies on those lookup tables, or an independently reviewed secure lookup mechanism. Granting SELECT without RLS, or granting BYPASSRLS, would defeat the intended isolation.

The profile and permission helper functions are SECURITY DEFINER and derive the actor from `auth.uid()` and the active profile. Their current execute privileges are available to authenticated and anon (through effective grants); the eventual design should explicitly review and minimize these grants rather than relying on PostgreSQL's default PUBLIC EXECUTE.

## Production facts observed

- All inspected business tables have RLS enabled; none had FORCE ROW LEVEL SECURITY enabled.
- Table owners for the inspected public tables are `postgres`.
- The operation ledger has a deny-all policy for `anon` and `authenticated`; table DML grants are held by `service_role`.
- Authenticated has table DML grants on payments, expenses, donations, members, member-fund links, and beneficiaries. These grants do not by themselves authorize rows; the policies below remain decisive.
- The existing profile helpers are owned by postgres, SECURITY DEFINER, and configured with an empty search_path:
  - `private.v67_has_permission(text)`
  - `private.v67_profile_role()`
  - `private.v67_profile_tambon()`
  - `private.v67_profile_member()`
- `private.v67_audit_row()` is SECURITY DEFINER, owned by postgres, uses an empty search_path, and writes the audit event in the business transaction while serializing the hash chain with a transaction-scoped advisory lock.

## Policy parity matrix

### Payments — `v67_payments`

- INSERT: Admin, or a caller with `payments.create` whose member belongs to the caller's tambon and whose selected fund is central or belongs to that member's tambon.
- SELECT: Admin, executive, auditor; otherwise `payments.read` plus member/tambon scope; a member can read their own payments.
- UPDATE: Admin, or Treasurer with `payments.update`, same-tambon member, and fund compatibility (central or same tambon).
- DELETE: no permissive policy was observed, so the authenticated table grant alone does not permit deletion.
- Audit: INSERT/UPDATE/DELETE row trigger exists.

### Expenses — `v67_expenses`

- INSERT: Admin, or Treasurer with `expenses.create` and a non-central fund belonging to the caller's tambon.
- SELECT: Admin, executive, auditor; or Treasurer with `expenses.read` and a non-central fund belonging to the caller's tambon.
- UPDATE: Admin, or Treasurer with `expenses.update` and a non-central fund belonging to the caller's tambon.
- DELETE: Admin, or Treasurer with `expenses.update` and a non-central fund belonging to the caller's tambon. This is broader than the intended immutable-cancellation workflow and must be addressed in a separate reviewed policy change before write-path enablement.
- Audit: INSERT/UPDATE/DELETE row trigger exists.

### Donations — `v70_donations`

- INSERT: Admin, or Treasurer with `payments.create` and a non-central fund belonging to the caller's tambon.
- SELECT: Admin, executive, auditor; or Treasurer with `payments.read` and a non-central fund belonging to the caller's tambon.
- UPDATE: Admin, or Treasurer with `payments.update` and a non-central fund belonging to the caller's tambon.
- DELETE: Admin only.
- Audit: no row-audit trigger was found in the inspected trigger set. Do not enable donation writes until equivalent immutable audit coverage is designed and tested.

### Members — `v67_members`

- INSERT: `members.create` and Admin or caller's tambon.
- SELECT: `members.read` plus Admin/executive/auditor or same-tambon scope; a linked member can read their own row.
- UPDATE: `members.update` and Admin or caller's tambon, both USING and WITH CHECK.
- DELETE: Admin only. Parent deletion can cascade to dependent records, so a write-path hard-delete prohibition must cover this parent table and all dependent paths.
- Audit: INSERT/UPDATE/DELETE row trigger exists.

### Member-fund links — `v67_member_funds`

- INSERT: Admin, or Treasurer with `funds.update`, member in caller's tambon, and non-central fund in caller's tambon.
- SELECT: Admin, executive, auditor; linked member can read their own link; or scoped Treasurer with `members.read`.
- UPDATE: Admin, or scoped Treasurer with `funds.update`, with the same member and fund scope.
- DELETE: Admin, or scoped Treasurer with `funds.update`, with the same member and fund scope.
- Audit: no row-audit trigger was found in the inspected trigger set.

### Beneficiaries — `v67_member_beneficiaries`

- INSERT: Admin, or Registrar with `members.update` and parent member in caller's tambon.
- SELECT: Admin, executive, auditor; linked member can read their own beneficiaries; or scoped Registrar with `members.read`.
- UPDATE: Admin, or scoped Registrar with `members.update`, parent member in caller's tambon.
- DELETE: Admin only.
- Audit: no row-audit trigger was found in the inspected trigger set.

### Lookup and operation tables

- `v67_funds`: authenticated has table DML grants and RLS is enabled. The executor design must inspect and preserve its SELECT policy before using it in row-scope checks.
- `v67_profiles`: authenticated has table DML grants and RLS is enabled. Prefer the active-profile helper for actor resolution; do not grant broad profile reads to the executor.
- `v70_sync_operations`: deny-all policy for anon/authenticated; service_role has DML grants. The atomic RPC must be the only intended caller-facing path to this ledger. Any executor policy must bind rows to `auth.uid()` and must not expose direct browser access.
- `v67_audit_events`: authenticated has SELECT only; service_role has broad table grants. Existing audit trigger writes as SECURITY DEFINER. The executor should not receive direct audit UPDATE/DELETE privileges.

## Design requirements before a disposable integration prototype

1. Map every policy on `v67_funds`, `v67_profiles`, and all foreign-key lookup tables referenced by the selected operation allowlist.
2. Create a policy-to-policy equivalence test table: role, permission override, member tambon, fund scope, operation, expected allowed/denied result.
3. Explicitly define executor SELECT policies for lookup tables needed by RLS subqueries. These must not expose rows to the caller through direct API access.
4. Keep executor role NOLOGIN, NOBYPASSRLS, not a member of authenticated, and not owner of business tables.
5. Keep the function's SECURITY DEFINER ownership narrow; use a fixed search_path and fully qualified names.
6. Confirm `auth.uid()` and active-profile helpers return the request actor under the executor role using real JWT integration tests.
7. Keep audit trigger execution inside the same transaction; add donation, member-fund, and beneficiary audit coverage before enabling those writes.
8. Replace hard-delete routes with audited archival/status transitions only after mapping all FK cascades and dependent data.
9. Test that a caller cannot use RPC arguments to change actor, fund, tambon, member, status, receipt number, or audit attribution outside their permission.
10. Do not create a Production migration or change deployed Edge Function until all tests pass in a disposable Supabase project.


## Immediate source-level mitigation applied (not deployed)

The source-controlled `v70-sync` allowlist now sets `deleteAllowed: false` for both `member_fund` and `beneficiary`. The source safety test now fails if any entity re-enables permanent deletion through this Edge Function.

This closes only the Edge Function route in the repository source. It does **not** change the deployed Production v7 function, direct authenticated table DML grants, RLS DELETE policies, or the parent-member cascade path. Those remain open remediation items requiring a separately reviewed database migration and deployment approval. Do not represent this source-only mitigation as a Production fix.

A beneficiary archival/status field has not yet been verified in the live schema. Until its lifecycle and audit design are implemented, beneficiary deletion remains disabled rather than pretending an existing update is an archival operation.

## Explicit exclusions

- No role, grant, policy, trigger, function, or schema was created or altered.
- No Production member, payment, expense, donation, application, or receipt record was read or changed.
- No receipt sequence design was finalized.
- No Preview, Merge, or Deploy was performed.
