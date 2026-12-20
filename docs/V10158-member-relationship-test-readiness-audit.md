# V101.58 — Member Relationship Test Readiness Audit

## Status

Repository source review only. No SQL was executed, no PostgreSQL instance was started, and no test result is claimed. No Production database, Auth, RLS, Storage, Edge Function, Vercel Preview, merge, deployment, or paid Staging resource was touched.

## 1. Source files inspected

- `supabase/migrations/20261218091500_v10155_admin_member_fund_correction.sql`
- `tests/v10155-admin-member-fund-correction.test.mjs`
- `tests/postgres/v10155-admin-member-fund-correction.sql`
- `supabase/migrations/20261129150551_v67_security_scope_audit_and_auth_triggers.sql`
- `docs/v101-member-fund-rls-scope-contract.md`
- `docs/V10157-member-fund-and-beneficiary-workflow-contract.md`

## 2. Confirmed implementation/test mismatches

### P0 — V101.55 replaces the attached identity guard with a forgeable exception

**Correction to the initial V101.58 finding:** the trigger gap described here was incorrect. Migration V101.54 (`20261218090000_v10154_harden_member_fund_relationships.sql`) explicitly creates both `v67_member_funds_lifecycle_guard` and `v67_member_funds_audit`. V101.55 uses `CREATE OR REPLACE FUNCTION` on the same lifecycle guard function, so the previously installed trigger remains bound to that function's OID and executes the replaced body. The V101.55 row-audit expectation is therefore supported by the V101.54 trigger installation.

The actual P0 is the replacement guard's trust in caller-settable custom GUC values `app.v67_member_fund_correction` and `app.v67_member_fund_correction_reason`. An authenticated caller can set those values before a direct UPDATE; they do not prove that the Admin RPC authorized the mutation.

Required proof: test trigger existence/enabled state and function identity in `pg_trigger`; then, while temporarily granting the identity columns inside a rolled-back test transaction, prove that both Admin and Treasurer direct updates remain denied even after setting the exact legacy GUC values. The dedicated Admin RPC must still succeed and emit both the row audit and reason-bearing command audit.

### P0 — Identity guard is active, but the exception can be forged

The lifecycle guard is attached by V101.54 and remains attached when V101.55 replaces the function body. However, the V101.55 body authorizes identity changes when two caller-settable custom settings match expected values. An authenticated caller can set those same values before a direct UPDATE, so the trigger's exception is forgeable.

Required proof: under the actual API roles, direct identity UPDATE must fail even after the caller sets both custom settings. The authorized correction command must still succeed through a database-enforced privileged boundary that cannot be recreated by the caller.

### P1 — Test coverage does not exercise direct-table mutation paths

The existing V101.54 PostgreSQL regression already tests inactive-fund INSERT/reactivation, ending a historical link, direct Treasurer identity UPDATE denial through column grants, hard DELETE denial, and an attributed row-audit event. The V101.55 SQL regression adds Treasurer RPC denial, Admin RPC success, reason-bearing command audit, and stale expected identity.

The combined workflow still lacks these proofs:
- catalog-level assertion that both triggers exist, are enabled, and reference the intended functions;
- forged custom-GUC attempts by Admin and Treasurer, including direct UPDATE with temporary identity-column grants to exercise the trigger rather than only the ordinary grant boundary;
- duplicate target-pair conflict for the correction RPC;
- forced row-audit failure rollback (V101.60 now covers forced command-audit failure rollback);
- concurrent correction and audit-chain serialization;
- idempotency replay and payload mismatch, if command idempotency is adopted.

These tests are mandatory because disabling generic Sync writes does not disable direct PostgREST table writes.

### P1 — Existing audit writer permits null actor attribution

The inspected `private.v67_audit_row()` uses `coalesce(v_actor::text,'SYSTEM')` in the hash input and inserts `auth.uid()` as `actor_id`. It therefore supports null actor attribution for some writes. That may be acceptable for verified system events, but it is not sufficient for human member/beneficiary lifecycle commands. Those commands must explicitly reject a null authenticated actor or require a separately designed, attributable system-initiated event contract.

### P1 — Beneficiary lifecycle schema is not ready for replacement history

The inspected beneficiary table shape has no lifecycle status, effective dates, or superseding-row relationship. The existing generic Sync guard blocks beneficiary writes in branch source, but no database-owned replacement/end workflow or queryable former-beneficiary history model is present in the reviewed files.

Do not implement replacement by overwriting the previous person's identity or by deleting the previous row.

## 3. Test suite design required before implementation

Use a disposable PostgreSQL database and the exact migration chain required by the fixture. Tests must run as the `authenticated` role with JWT claim simulation and active/inactive profile fixtures; superuser-only assertions are not proof of RLS or grants.

### A. Migration catalog assertions

- `v67_member_funds` lifecycle trigger exists, is enabled, and points to the approved guard function.
- `v67_member_funds` audit trigger exists, is enabled, and points to `private.v67_audit_row()`.
- Beneficiary audit/lifecycle triggers exist only after an approved additive lifecycle model is implemented.
- No broad authenticated UPDATE/DELETE grant remains on protected tables; inspect `information_schema.role_table_grants` and `role_column_grants`.
- PUBLIC/anon cannot execute privileged workflow functions; authenticated can execute only the approved named commands.
- SECURITY DEFINER functions have a pinned empty `search_path` and schema-qualified object references.

### B. Member-fund behavior

- Admin add across tambons succeeds only for active member/fund and creates attributed audit.
- Treasurer add succeeds only for same-tambon, non-central active fund with effective `funds.update`.
- Inactive fund blocks new link and reactivation.
- Existing relationship can be ended after fund deactivation.
- Duplicate `(member_id,fund_id)` is rejected deterministically.
- Rejoin reuses the existing unique relationship row and preserves prior-period history according to the approved model.
- Direct identity update fails for Admin and Treasurer ordinary sessions.
- Setting arbitrary custom GUC values does not grant identity-update authority.
- Direct hard DELETE fails for all ordinary authenticated roles.
- Admin correction requires reason, expected old identity, active Admin profile, and the dedicated non-forgeable command boundary.
- Cross-tambon and central-fund scope follows the approved Admin/Treasurer contract.

### C. Beneficiary behavior

- Admin and same-tambon Registrar can add/update only in scope.
- Cross-tambon Registrar and unrelated roles are denied.
- Member cannot enumerate or mutate beneficiary PII.
- Ordinary updates cannot reassign beneficiary to another member.
- Replacement creates a new current row and retains the old row with effective-end metadata.
- Concurrent replacement yields one current beneficiary where the approved business rule requires uniqueness.
- Audit records actor, action, changed field names, and reason; never log plaintext ID-card data or ciphertext.
- Parent member lifecycle does not silently cascade-delete beneficiary history.

### D. Atomicity, retry, and concurrency

- Business row, row audit, reason-bearing command event, and idempotency result commit or roll back together.
- A forced audit insert failure rolls back the business mutation.
- Same actor/command/idempotency key and same canonical payload replays the prior result.
- Same key with a different payload returns conflict.
- Concurrent duplicate add/reactivation/replacement attempts produce one valid outcome.
- Concurrent audit writes follow the existing `pg_advisory_xact_lock(hashtext('v67_audit_chain'))` protocol without chain forks.

## 4. Test harness discovery status

The branch already contains `.github/workflows/v101-postgres-rls-runtime.yml`. It provisions an ephemeral PostgreSQL 17 service inside a GitHub-hosted Actions job, installs pgcrypto, loads `tests/postgres/v101-bootstrap.sql` (a minimal Auth compatibility shim, not a complete Supabase stack), applies a reviewed migration slice, and runs SQL assertions using synthetic fixtures. It includes V101.54 and V101.55 in the migration sequence.

This is a reproducible disposable PostgreSQL harness, but it does not emulate the complete Supabase platform: it does not start GoTrue or PostgREST and does not validate HTTP/JWT gateway behavior. The role tests use PostgreSQL roles plus the `request.jwt.claim.sub` compatibility setting. Node tests use `node:test` and source assertions; they complement, but do not replace, SQL runtime tests.

No root `package.json` or Supabase CLI config was established from the queried paths; neither is required for this specific SQL harness. Do not provision paid infrastructure.

## 5. Recommended implementation sequence

1. Redesign the correction authorization boundary; remove custom-GUC authorization.
2. Add an explicit migration catalog test that fails if the guard/audit triggers are absent.
3. Add narrow authenticated grants and RLS policy changes, with direct-table negative tests.
4. Add member-fund lifecycle commands and audit in one transaction.
5. Add the beneficiary history model and dedicated commands only after the business rules are approved.
6. Build/identify the disposable PostgreSQL test bootstrap and run all role/scope/rollback/concurrency tests.
7. Request explicit review before any Production migration or deployment.

## 6. Release decision

**NO-GO for V101.55.** Do not apply or deploy the current correction migration. The next safe coding task is a redesigned migration plus a reproducible disposable PostgreSQL test harness. The current branch-level generic Sync guard remains containment only and does not secure direct PostgREST access.

No user action is required. No Merge, Preview, Deploy, Production write, or Staging resource is authorized.

## 7. V101.60 implementation update — 2026-12-20

A branch-only remediation has now been added:
- `supabase/migrations/20261220120000_v10160_nonforgeable_member_fund_correction.sql`
- `tests/v10160-nonforgeable-member-fund-correction.test.mjs`
- `tests/postgres/v10160-nonforgeable-member-fund-correction.sql`
- Updated `.github/workflows/v101-postgres-rls-runtime.yml` to include the V101.60 migration and tests in the existing PostgreSQL 17 disposable workflow.

V101.60 replaces the GUC bypass with a private capability row bound to `pg_current_xact_id()`, backend PID, authenticated actor, relationship, and exact old/new identity. The BEFORE trigger consumes the matching row once. The RPC validates Admin, reason, expected old identity, target existence, duplicate pair, and active-fund rule, then writes the row audit and reason-bearing command event in the same transaction.

The SQL test explicitly attempts forged legacy GUC updates as Admin and Treasurer while temporarily granting identity-column UPDATE inside a rolled-back transaction. It also checks trigger catalog state, capability-table privileges, successful Admin RPC, both audit events, chain linkage, capability consumption, and a forced command-audit failure that must roll back the relationship mutation, row audit, and capability together.

**Not yet executed:** no GitHub Actions run has been triggered from this branch update. V101.60 is source-added only; its SQL correctness is not yet established. Keep V101.55 NO-GO until V101.60 passes the disposable workflow and independent review.


## 8. V101.60 final disposable PostgreSQL 17 result — 2026-12-20

The final candidate was validated in draft PR #235 using the repository's disposable PostgreSQL 17 workflow. The run passed:
- migration replay inventory (48 SQL migration files);
- source-safety and role-read policy matrix checks;
- V101.54/V101.55 baseline member-fund regression;
- V101.60 Node source assertions and PostgreSQL runtime assertions;
- forged legacy custom-GUC attempts as Admin and Treasurer;
- Admin RPC correction, row-audit + reason-bearing command-audit chain;
- forced command-audit failure rollback;
- active relationship reassignment to an inactive fund rejected even when a matching one-use capability is present (race simulation).

The V101.60 trigger now rechecks active target funds when an active relationship changes fund, and locks the fund row with `FOR SHARE`. The Admin RPC also obtains `FOR SHARE` on its target fund before issuing the capability, preventing a concurrent deactivation from slipping between validation and update.

This is evidence from an ephemeral PostgreSQL 17 database with synthetic fixtures and a minimal Auth compatibility shim. It is not a full Supabase/PostgREST/GoTrue test, and it does not authorize Production migration. Draft PR #235 remains open and must not be merged without explicit approval and independent review.
