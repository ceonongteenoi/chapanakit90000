# V103.93 — Migration replay coverage and application-read integration gates

**Status:** read-only source audit; documentation only.  
**Base:** `feat/v10391-caller-jwt-application-review-edge-candidate`, including V103.92.  
**Scope:** compare the repository migration inventory with the PostgreSQL RLS runtime workflow and reconcile the current application-read candidate with canonical application/fund schema.  
**Safety:** no database connection, live data access, migration, secret change, runtime edit, Preview, Production deployment, or merge.

## Executive findings

1. The PostgreSQL RLS workflow is a valuable disposable regression suite, but it is **not a complete replay of every migration in timestamp order**. It applies a selected subset of migrations plus test bootstrap/fixture SQL. Passing that workflow must not be described as proof that the full production migration chain replays from an empty database.
2. The current application-read candidate in `supabase/functions/application-read/handler.ts` is summary-only, not an audited review API. It uses caller JWT and a fixed projection, but reads `v67_applications` directly and does not join the normalized `v67_application_funds` relation or append a dedicated PII-read audit event.
3. `v67_application_funds` is deliberately revoked from browser roles in V103.66. Application fund counts/labels cannot safely be added to a browser query by simply joining this table.
4. V103.88/V103.89 fixture RPCs and V103.90/V103.91 endpoint candidates remain fixture/source candidates. Their current fixture schema must not be treated as the canonical database schema.

## Evidence inspected

- Complete `supabase/migrations/` path inventory on the V103.91 feature branch.
- `.github/workflows/v101-postgres-rls-runtime.yml`, including its copy/apply steps.
- `tests/postgres/v101-bootstrap.sql` and `tests/postgres/v101-rls-runtime.sql`.
- Canonical migrations:
  - `20261129150434_v67_core_schema_and_rls.sql`
  - `20261223140000_v10366_application_fund_links.sql`
  - `20261224100000_v10368_atomic_application_submit.sql`
  - `20261224120000_v10369_application_submit_api.sql`
  - `20261224130000_v10377_restrict_direct_atomic_submit_rpc.sql`
- Existing `application-read` handler and shared DTO mapper.
- V103.88/V103.89 disposable PostgreSQL fixtures and V103.90/V103.91 caller-JWT endpoint candidates.

## 1. PostgreSQL workflow replay boundary

The workflow creates a PostgreSQL 17 service, creates local roles and an `auth.uid()` shim through `v101-bootstrap.sql`, then applies a curated list of canonical migrations and test fixtures.

The workflow does not currently apply every migration in the repository inventory. Examples of omitted migration files include:

- Initial auth/role migrations: `20261128042701_shared_auth_role_based_kv.sql`, `20261128042752_revoke_public_rls_trigger_exec.sql`, `20261128092144_enforce_active_staff_roles.sql`, `20261128092310_move_staff_role_lookup_to_private_schema.sql`.
- V67 seed and import migrations: `20261129150514_v67_seed_funds_profiles_and_indexes.sql`, `20261129152135_v67_import_synthetic_members_and_payments.sql`, `20261129152303_v67_import_synthetic_applications_and_claims.sql`, `20261129152333_v67_import_synthetic_expenses_and_levy_rounds.sql`.
- Other V67/V69/V70 migrations, including `20261129155754_v67_member_funds_policy_tuning.sql`, member-portal credential/session migrations, several V70 permission/scope migrations, and later operational/backup migrations.

Some of these omissions may be intentional because the smoke suite uses its own bootstrap and fixtures. That is acceptable for a targeted regression suite, but it means the workflow is not an end-to-end migration replay and cannot validate ordering, dependencies, seed compatibility, or upgrade behavior for the omitted files.

### Required test layers

1. **Targeted RLS regression:** keep the existing workflow and describe it as a curated disposable smoke suite.
2. **Full clean replay:** add a separate disposable PostgreSQL job that applies all production-intended migrations in timestamp order from an empty database, with only documented Supabase platform prerequisites. Do not silently replace migrations with fixture look-alikes.
3. **Upgrade replay:** apply the chain to a representative synthetic pre-existing schema/data snapshot, then verify constraints, indexes, RLS, function ownership, SECURITY DEFINER search_path, grants, and rollback.
4. **Auth/PostgREST integration:** after SQL replay, test actual caller JWT behavior and RPC/table access. A local `auth.uid()` shim is not equivalent to Supabase Auth/PostgREST integration.

Any migration intentionally excluded from full replay must have a documented reason and a separate test proving its prerequisite assumptions.

## 2. Canonical application/fund read contract

- `v67_applications` stores application summary columns and `applicant_data jsonb`; the latter is a broad sensitive payload and must not be selected for list views.
- V103.66 creates `v67_application_funds(application_id, fund_id, source_fund_key)` as the normalized application/fund relation.
- V103.66 revokes direct access to the junction and mapping-issue tables from `public`, `anon`, and `authenticated`; only server-side access is granted.
- Therefore, a canonical list DTO that includes fund counts or labels must be computed through a narrowly authorized server-side function/RPC. Do not grant browser SELECT on the junction merely to satisfy a UI projection.
- Application list summaries should not return national ID, phone, DOB, address, beneficiary details, raw applicant JSON, attachments, OCR, signatures, or health-related fields.
- Review detail requires a separate minimized DTO and an explicit role/permission/field policy. Every request, including replay, must re-check the current active profile, effective permission, and current tambon scope before returning data.

## 3. Existing application-read candidate

`supabase/functions/application-read/handler.ts` is an unwired summary-only candidate:

- Validates a caller Bearer JWT using `auth.getUser(token)`.
- Uses the public/anon key with the caller JWT; it does not use Service Role.
- Checks an active profile and allows Admin or Registrar with the effective `applications.read` override semantics.
- Reads a fixed application metadata projection and relies on table RLS for row scope.
- Does not select `applicant_data` and does not return PII.
- Does not use a transaction-safe audited read RPC; it is not the proposed audited review-detail endpoint.
- Does not return fund relationships/counts.
- Is not wired to the browser and has not been deployed or integration-tested against Supabase Auth/PostgREST.

This handler must remain labelled as an isolated summary candidate. Do not describe it as completing the V103.88/V103.89 audited list/review APIs.

## 4. Required implementation sequence

1. Preserve the current targeted RLS workflow as a regression suite; correct its labels/documentation so it is not called a full migration replay.
2. Build a separate full-chain replay job with explicit Supabase platform shims, ordered migrations, failure-on-first-error, and catalog assertions.
3. Resolve the canonical read-role policy using `private.v67_has_permission('applications.read')`, current active profile, and current tambon. Preserve explicit permission overrides. Keep Treasurer denied.
4. Decide whether Executive/Auditor receive summary-only access. Current application table RLS denies them direct SELECT; do not broaden access implicitly.
5. Implement list DTO against actual `v67_applications` and `v67_application_funds`, with no raw JSON and no direct browser junction access.
6. Implement detail DTO only after encrypted applicant PII storage and audited reveal/read boundaries are integrated.
7. Test clean replay, upgrade replay, positive/negative JWT cases, role overrides, tambon reassignment, request replay, and direct table/RPC privilege boundaries.
8. Wire the frontend only after the server contract and integration tests pass.

## Release decision

**Blocked for migration, browser wiring, and deployment.** The existing workflow proves selected regression fixtures, not the complete migration chain. The current summary handler is not an audited application/fund read API. V103.69's plaintext national ID persistence and the absence of a verified real-schema encrypted read path remain release blockers.

No Production data or schema was accessed or changed. No secrets, Auth, RLS, Storage, Edge Functions, Preview, or Production deployment were changed. No merge is authorized by this audit.
