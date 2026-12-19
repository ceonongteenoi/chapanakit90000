# V101.80 — Atomic Sync executor preflight and audit coverage

Status: documentation-only preflight. This is not an implementation plan approval and does not add an executor role, RPC, migration, grant, RLS policy, Edge Function, or frontend integration.

## Verified repository baseline

The reviewed v70-sync source currently:
- validates a fixed entity and operation allowlist in the Edge Function;
- reserves and finalizes `v70_sync_operations` through a service-role client;
- performs the business-table write through a separate client carrying the caller JWT;
- therefore commits the ledger and business mutation in separate database transactions;
- does not make the operation ledger directly accessible to anon/authenticated (the migration revokes their table privileges and grants service_role);
- has no server-side fund-purpose classifier in the reviewed source.

A failed ledger finalization after a successful business write can leave an ambiguous pending operation. A client must retry only with the same operation key and must not invent a new key after a timeout.

## Existing row-audit trigger inventory

The repository migration `20261129150551_v67_security_scope_audit_and_auth_triggers.sql` creates row-audit triggers for:

| Table | Row audit trigger in migration |
|---|---|
| `v67_members` | Yes |
| `v67_profiles` | Yes |
| `v67_funds` | Yes |
| `v67_applications` | Yes |
| `v67_payments` | Yes |
| `v67_claims` | Yes |
| `v67_expenses` | Yes |
| `v67_approval_requests` | Yes |
| `v67_member_requests` | Yes |
| `v70_donations` | No |
| `v67_member_funds` | No |
| `v67_member_beneficiaries` | No |
| `v67_claim_beneficiaries` | No |
| `v67_levy_items` | No |

The trigger function derives actor from `auth.uid()`, role from the profile helper, serializes the hash chain with a transaction-scoped advisory lock, and writes to `v67_audit_events`. The audit event table has an immutability trigger for UPDATE/DELETE.

This is source/migration evidence, not a fresh live inspection of every deployed trigger. Before any rollout, compare the deployed catalog against this inventory.

## Current policy boundary and executor-role implications

The inspected policies are targeted to `authenticated` and use SECURITY DEFINER helpers such as `private.v67_profile_role()`, `private.v67_profile_tambon()`, and `private.v67_has_permission(text)`.

Important examples:
- application SELECT is limited to Admin or a Registrar with `applications.read` in the assigned tambon;
- payment UPDATE checks Admin or Treasurer with `payments.update` and the member's tambon;
- claim UPDATE checks Admin/Executive or a Treasurer in the claim tambon;
- member-fund INSERT/UPDATE/DELETE policies are scoped to Admin or a Treasurer with `funds.update` and member/fund tambon checks;
- the current member-fund policy suite still has known gaps around inactive-fund linking, same-tambon member reassignment, hard delete, and missing row-audit coverage. These are explicitly tested as gaps in the disposable PostgreSQL suite.

A SECURITY DEFINER RPC running as a dedicated executor role will not automatically inherit policies written `TO authenticated`. A new role-targeted policy set must be shown to preserve every intended permission and scope. Do not solve ledger access by changing the business mutation to service_role or by making the executor a table owner/BYPASSRLS role.

## Required preflight before a transaction prototype

1. Inventory actual deployed table owners, grants, role memberships, default privileges, RLS enable/force flags, policies, function owners, SECURITY DEFINER flags, search paths, and EXECUTE grants.
2. Resolve the exact command allowlist and permission for each entity/action; do not expose generic arbitrary CRUD through the RPC.
3. Confirm all required business tables have an active row-audit trigger writing to the same immutable audit chain. Add disposable tests for missing audit tables before considering any migration.
4. Prove `auth.uid()`, active-profile lookup, role, permission overrides, and tambon/member scope resolve correctly inside the candidate execution context.
5. Prove the executor role is NOLOGIN, not SUPERUSER, not BYPASSRLS, not a business-table owner, and has only minimum table/sequence/function privileges.
6. Prove PUBLIC and anon cannot execute the RPC; authenticated cannot directly read or mutate the ledger.
7. In disposable PostgreSQL, test same-key replay, conflicting payload, concurrent duplicate requests, timeout-after-commit retry, and forced failure after business DML. Business row, audit event, and final ledger result must commit or roll back together.
8. Do not include receipt allocation in the first prototype. Receipt series, payment/donation split, and existing global uniqueness need a separate approved contract.
9. Do not add application writes to the Sync RPC until the PII read boundary, fund-purpose enforcement, and application payload authorization are separately proven.
10. Reconcile the repository source with the deployed Edge Function version before any rollout.

## Explicit exclusions

- No Production data reads or writes.
- No Supabase migration, schema, RLS, grant, role, Auth, Storage, RPC, or Edge Function change.
- No Vercel Preview, Merge, or Deploy.
- No receipt renumbering or historical financial mutation.
- No claim that a disposable PostgreSQL test proves live Supabase JWT or deployed Edge Function behavior.

## Release gate

**Preflight only.** The next safe implementation step is a disposable PostgreSQL executor-role prototype after the catalog/privilege inventory and missing-audit-table scope are resolved. Stop if preserving current RLS semantics requires broader privileges or weakening policy boundaries.
