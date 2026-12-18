# V101 PostgreSQL RLS runtime smoke suite

## Purpose

Run a small, real PostgreSQL test against a reviewed subset of the repository's Supabase migrations. The test uses an ephemeral PostgreSQL 16 service in GitHub Actions and synthetic fixture rows only.

This is a PostgreSQL RLS smoke test, not a complete Supabase local stack, not a PostgREST test, and not a replay of all repository migrations.

## Explicit migration allowlist

The workflow applies only these four existing migrations, in this order:

1. `20261129150434_v67_core_schema_and_rls.sql`
2. `20261129150551_v67_security_scope_audit_and_auth_triggers.sql`
3. `20261217074621_restrict_application_reads_remove_exec_auditor_broad_access_20261217.sql`
4. `20261217074639_tighten_application_read_to_admin_and_scoped_registrar_20261217.sql`

The workflow does not discover migrations dynamically. Seed, synthetic-import, backup, and destructive-reset migrations cannot be included by globbing the directory.

## Test bootstrap

`v101-bootstrap.sql` creates only the minimum test primitives needed by the allowlisted slice:

- PostgreSQL roles `anon`, `authenticated`, and `service_role`
- A minimal `auth.users` table with the metadata columns referenced by the auth trigger
- A test-only `auth.uid()` function backed by the PostgreSQL request claim setting
- The `extensions` schema and `pgcrypto` extension used by the existing audit trigger

The shim does not issue JWTs, validate tokens, implement GoTrue, or expose an HTTP/Data API. It must never be copied into a production database.

## Runtime assertions

The SQL suite creates clearly synthetic users, members, and applications, then verifies:

- Registrar member reads are restricted to the Registrar's assigned tambon.
- Admin can read members across tambons.
- The final application policy allows Admin and scoped Registrar only.
- Auditor and Executive have no direct application-row visibility.
- An inactive Registrar profile fails closed.
- An Admin member update emits an audit event attributed to that Admin in the same transaction.
- Authenticated users cannot mutate the audit ledger.
- The anon role has no direct member-table grant.

The tests use separate transactions and roll them back after each assertion.

## Limits

Passing this suite proves only that this allowlisted SQL slice executes and that these tested PostgreSQL role/RLS behaviors work under the test shim. It does not prove:

- Full replay safety or syntax correctness of all 45 migrations.
- Supabase Auth/GoTrue, JWT signature validation, PostgREST, Storage, Realtime, Edge Functions, or browser behavior.
- Every role, table, mutation, fund/tambon policy, approval flow, financial transition, or direct-API bypass.
- Production configuration equivalence.

Any broader claim requires additional reviewed migration slices and tests. Never use Production credentials, service-role keys, real member data, or real financial data in this workflow. No Supabase project is contacted or modified. No Preview or Production deployment is created, and no paid infrastructure is provisioned.

## Fund-scope finding (not yet enforced by this test slice)

Review of the allowlisted core migration found:

- `v67_funds_read` grants visibility when `funds.read` is effective, or when the profile role is Admin/Executive.
- `v67_funds_manage` is an authenticated `FOR ALL` policy for Admin and Treasurer. Its predicate checks the role only; it does not constrain a Treasurer to assigned fund IDs or tambons.
- The reviewed core migration defines `fund_id` references on financial tables, but does not define a `v67_member_funds` membership-mapping table or an equivalent Treasurer-to-fund assignment relation in this migration slice.

Consequently, this suite does **not** certify fund-level isolation. In particular, the current Treasurer fund-management policy is broader than a per-fund assignment model. Treat this as a security/design gap to resolve before enabling real fund operations. Do not add a passing assertion that normalizes the broad access as desired behavior.

Required follow-up before a production authorization change:

1. Confirm the canonical fund-assignment model and whether assignments are per fund, per tambon, or both.
2. Define explicit Admin and Treasurer access rules for each fund and each operation.
3. Add isolated PostgreSQL tests proving an assigned Treasurer can access only assigned funds and cannot read/update another fund through direct SQL/PostgREST-equivalent paths.
4. Verify all financial tables and RPC/Edge Function paths enforce the same scope.
5. Only then prepare a migration for explicit review and approval. No production schema or policy has been changed by this PR.
