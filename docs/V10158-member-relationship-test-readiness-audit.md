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

### P0 — V101.55 correction test expects a row audit event that the inspected migration chain does not attach

The V101.55 SQL test asserts that an `UPDATE` event exists for `v67_member_funds` after the correction RPC. The inspected core audit-trigger migration creates row-audit triggers only for `v67_members`, `v67_profiles`, `v67_funds`, `v67_applications`, `v67_payments`, `v67_claims`, `v67_expenses`, `v67_approval_requests`, and `v67_member_requests`. `v67_member_funds` and `v67_member_beneficiaries` are absent from that trigger list.

The V101.55 migration defines `private.v67_guard_member_fund_lifecycle()` but does not attach it with `CREATE TRIGGER`. It also does not attach the row-audit trigger. Therefore the test's expectation of a row-level `UPDATE` audit event is unsupported by the migration source currently under review.

Required proof: a disposable PostgreSQL test must inspect `pg_trigger` and assert both trigger existence, enabled state, and trigger function identity. The correction test must not assume an audit trigger exists merely because the trigger function is defined elsewhere.

### P0 — Identity guard is not active and the proposed exception can be forged

The lifecycle guard function is not attached. If attached as written, it trusts caller-settable custom settings `app.v67_member_fund_correction` and `app.v67_member_fund_correction_reason`. The existing correction RPC sets those settings, but the SQL source does not prevent an authenticated caller from setting the same custom settings before a direct UPDATE.

Required proof: under the actual API roles, direct identity UPDATE must fail even after the caller sets both custom settings. The authorized correction command must still succeed through a database-enforced privileged boundary that cannot be recreated by the caller.

### P1 — Test coverage does not exercise direct-table mutation paths

The current V101.55 SQL regression covers Treasurer denial, Admin RPC success, reason-bearing command audit, and stale expected identity. It does not test:
- trigger installation and enabled state;
- direct Admin/Treasurer `member_id` or `fund_id` updates;
- direct DELETE denial;
- forged custom GUC values;
- inactive fund INSERT/reactivation and end-after-fund-deactivation;
- duplicate-pair conflict;
- audit failure rollback;
- concurrent correction or audit-chain serialization;
- idempotency replay and payload mismatch.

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

The repository files inspected in this pass do not establish a complete root `package.json`, Supabase CLI config, or GitHub Actions PostgreSQL workflow at the queried paths. The current V101.55 Node test uses `node:test` and reads migration source; it is a source-pattern test, not proof that SQL executes successfully. The current SQL regression is a fixture-dependent script that states it runs after V101.54, but the exact reproducible command and disposable database bootstrap were not established in this review.

Before claiming an executable CI test, locate or create a documented disposable PostgreSQL bootstrap that applies the exact required migrations and synthetic fixtures, runs the SQL regression, and destroys the database. Do not add an assumed workflow command or silently introduce paid infrastructure.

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