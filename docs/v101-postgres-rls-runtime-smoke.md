# V101 PostgreSQL RLS runtime smoke suite

## Purpose

Run a focused PostgreSQL runtime test against an explicit, reviewed subset of the repository's Supabase migrations. GitHub Actions creates a disposable PostgreSQL 16 service and uses synthetic fixtures only.

This is not a complete Supabase local stack, not a PostgREST/JWT test, and not a replay of all repository migrations.

## Explicit migration allowlist

The workflow applies only these named migrations, in order:

1. `20261129150434_v67_core_schema_and_rls.sql`
2. `20261129150551_v67_security_scope_audit_and_auth_triggers.sql`
3. `20261129155700_v67_member_relations_and_legacy_meta.sql`
4. `20261129155733_v67_legacy_compatibility_fields.sql`
5. `20261129155754_v67_member_funds_policy_tuning.sql`
6. `20261201011426_v70_scope_payments_claims_member_funds_and_levy_items.sql`
7. `20261201014533_v70_scope_member_funds_reads_by_tambon.sql`
8. `20261201023222_v70_enforce_fund_and_levy_write_permissions.sql`
9. `20261217074621_restrict_application_reads_remove_exec_auditor_broad_access_20261217.sql`
10. `20261217074639_tighten_application_read_to_admin_and_scoped_registrar_20261217.sql`

The workflow does not discover migrations dynamically. Seed, synthetic-import, backup, and destructive-reset migrations are not included.

## Test bootstrap

`v101-bootstrap.sql` creates only the minimum test primitives:

- PostgreSQL roles `anon`, `authenticated`, and `service_role`
- A minimal `auth.users` table
- A test-only `auth.uid()` function backed by a PostgreSQL request-claim setting
- The `extensions` schema and `pgcrypto` extension used by the audit trigger

The shim does not issue JWTs, validate token signatures, implement GoTrue, or expose an HTTP/Data API. It must never be copied into Production.

## Runtime assertions

Synthetic users and records verify:

- Registrar reads are limited to the assigned tambon; Admin retains cross-tambon visibility.
- Treasurer A reads only same-tambon, non-central member-fund links; Treasurer B sees only their own tambon links.
- Admin can read all member-fund links, including the central-fund fixture.
- A Treasurer with effective `funds.update` can update an in-scope relationship status.
- Cross-tambon member/fund inserts and cross-tambon fund reassignment are denied.
- Application visibility remains Admin/scoped Registrar only; Auditor and Executive have no direct application-row visibility.
- Inactive Registrar profiles fail closed.
- Admin member updates emit attributed audit events; authenticated users cannot mutate the audit ledger.
- The anon role has no direct member-table grant.
- Rollback removes both the member-row mutation and its audit event.

## Known policy gaps intentionally detected

The runtime suite also reproduces two current-policy gaps using synthetic rows inside transactions that are rolled back:

1. A scoped Treasurer can reassign `member_id` to a different member in the same tambon through the ordinary UPDATE policy. The policy checks old and new row scope but does not make `member_id` and `fund_id` immutable.
2. A scoped Treasurer can hard-delete an in-scope `v67_member_funds` row. The inspected migration defines this DELETE policy, and the relationship table has no row-audit trigger in the reviewed migration slice.

3. The INSERT policy does not verify `v67_funds.is_active`. A scoped Treasurer can create a relationship to an inactive local fund. The test reproduces this using a disposable fixture and rolls the transaction back.

These checks are deliberately labelled as known gaps; their successful reproduction is not a security pass. They must be closed with an approved database policy/command design and audited lifecycle transitions before member-fund write paths are enabled.

The current final policy chain also makes Treasurer member-fund writes local-tambon and non-central-fund only. Central-fund relationship writes are Admin-only. Confirm that this matches the actual operating model for the four-tambon funeral group before enabling Treasurer workflows. Do not infer central-fund access from a fund's display name.

## Limits

Passing this suite proves only that the allowlisted migration slice executes and that these specific PostgreSQL RLS behaviors are observed under the test shim. It does not prove:

- Full replay safety or syntax correctness of all repository migrations.
- Supabase Auth/GoTrue, JWT signature validation, PostgREST, Storage, Realtime, Edge Functions, or browser behavior.
- Every role, table, mutation, approval flow, financial transition, or direct-API bypass.
- Production configuration equivalence.

No Production credentials, service-role keys, real member/financial data, or Supabase project connection are used. No Supabase schema, RLS, Auth, or business data is modified. No Edge Function, Preview, or Production deployment is created, and no paid infrastructure is provisioned.
