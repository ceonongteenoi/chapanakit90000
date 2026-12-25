# V103.14 — Two-Session Application Concurrency Tests

## Status

V103.14 adds a dedicated disposable PostgreSQL 17 workflow and two-session runner. The branch is isolated from Production. The workflow is configured to run only on pushes to `test/v10314-application-concurrency-tests` when the listed test files or workflow change.

Files:
- `tests/postgres/v10313-application-atomic-command.sql` — synthetic fixture with a bounded test-only pause after the identity/fund advisory lock.
- `tests/run-v10314-application-concurrency.sh` — launches independent psql processes and asserts race outcomes.
- `tests/v10314-application-concurrency.test.mjs` — static contract checks.
- `.github/workflows/v10314-application-concurrency.yml` — disposable PostgreSQL 17 CI job.

## Concurrent cases

### 1. Same actor, same operation key and same payload

Two independent PostgreSQL client processes submit the same command concurrently. The first holds the transaction briefly after acquiring the synthetic identity/fund lock. The second contends on the unique actor/operation-key reservation.

Expected:
- one completed command row;
- one application transition;
- one history row;
- one audit row;
- one outbox row;
- both callers receive the original result.

### 2. Different actors and different keys, same identity/fund

Two independent client processes submit two synthetic draft applications with the same identity token and fund, using different actors and idempotency keys.

Expected:
- one request commits;
- the other receives the explicit same-fund duplicate error after waiting on the transaction-scoped advisory lock;
- exactly one application remains submitted;
- exactly one lifecycle history event exists across the two candidate applications.

The existing partial unique index remains a final database-level guard. The advisory lock serializes the check-then-write path.

## Isolation and cleanup

The workflow starts a clean PostgreSQL 17 service, installs only the small Auth compatibility shim from `tests/postgres/v101-bootstrap.sql`, and runs the fixture. It does not connect to Supabase. The runner drops `v10313_fixture` on exit, including failure paths.

The bounded pause is test-only and limited to ten seconds. It is not a Production command parameter or application feature.

## What this does not prove

- No actual CI result is asserted until GitHub reports the workflow run for this branch commit.
- The Auth bootstrap is a local `auth.uid()` shim, not GoTrue or PostgREST JWT integration.
- The fixture's synthetic identity token is not the approved keyed HMAC identity implementation.
- This does not test real fund assignments, four-tambon role policy, Production application audit triggers, evidence/Storage, original form validation, or LINE delivery.
- The fixture is not a migration and must not be deployed to Supabase.
- A successful disposable race test does not authorize Production application writes.

## Release boundary

No Production data, Supabase schema, RLS, Auth, Storage, secret, RPC, Edge Function or frontend runtime was changed. No PR, Vercel Preview, Merge or Deploy was created.
