# V103.94 — Full migration replay candidate

**Status:** CI candidate; must pass GitHub Actions before considered validated.  
**Scope:** replay the complete repository migration directory, in lexical timestamp order, against a new disposable PostgreSQL 17 container.  
**Data boundary:** no Production credentials, no Supabase connection, no user data, no paid infrastructure, no deployment.

## Why this is a separate test

The existing V101 workflow is a curated RLS regression suite. V103.94 adds a separate clean replay to identify missing dependencies, migration ordering errors, privilege drift, and assumptions that were hidden by the selected-slice workflow.

## Disposable-only migrations

The full chain includes migrations that would be unsafe against a database with real operational data:

- V67 seed migration inserts default funds and derives profiles.
- Three V67 import migrations read legacy `public.kv` content and import synthetic members, payments, applications, claims, expenses, and levy rounds.
- V101.29 backup/reset migration snapshots records and then updates/deletes payments, levy rounds, claims, applications, and members.
- V101.70 backup migration copies the legacy `public.kv` table.

The CI job creates a brand-new empty database and does not seed `public.kv` or `auth.users`. These migrations therefore exercise their DDL and backup/reset statements only against empty disposable tables. This is not a Production migration recommendation.

## Platform compatibility shims

The bootstrap creates only the minimum objects required for SQL parsing and migration DDL:

- `anon`, `authenticated`, and `service_role` roles.
- `auth.users`, `auth.uid()`, and `auth.jwt()`.
- `storage.buckets` and `storage.objects` with the columns referenced by repository policies.
- `extensions.pgcrypto` for `extensions.digest`.
- `supabase_realtime` publication, with PostgreSQL started using `wal_level=logical`.
- A no-op `public.rls_auto_enable()` event-trigger signature solely because a historical migration revokes its privileges.

These are compatibility shims, not implementations of GoTrue, PostgREST, Supabase Storage, Realtime delivery, or the real Supabase RLS auto-enable helper. The test must never be represented as a Supabase integration test.

## Assertions

After replay, the job checks:

- Exactly 57 migration files were applied in sorted order.
- Canonical application, application-fund, Treasurer assignment, and document-fund relations exist.
- RLS is enabled on `v67_applications`.
- Historical backup artifacts were created only in the disposable database.
- `authenticated` cannot directly SELECT `v67_application_funds`.
- `authenticated` cannot directly EXECUTE the low-level atomic application submit RPC.

The V103.95/V103.96 fixtures add synthetic users and application rows after replay to test the final application RLS contract and the audited, minimized application-list RPC. They still do not prove data backfill correctness, Supabase JWT integration, or Edge Function integration.

## V103.96 extension

The runner now applies the V103.96 migration as part of the 57-file replay, then runs the V103.95 RLS fixture followed by the V103.96 audited list fixture. V103.96 verifies minimized response fields, canonical application-fund counts, Admin/Registrar authorization, Registrar tambon scope, explicit permission denial, denied roles, replay re-authorization after profile deactivation, private audit-table grants, and allow/deny audit persistence. These remain disposable PostgreSQL tests only.

## Known limitations and follow-up

1. A successful run proves clean SQL replay against this explicit PostgreSQL compatibility layer only.
2. It does not prove upgrade behavior from an existing database snapshot.
3. It does not execute GoTrue, PostgREST, Storage API, Realtime delivery, or Edge Functions.
4. It does not validate actual Vault key provisioning or encrypted applicant PII integration.
5. If the replay fails, fix only the disposable harness or the specific migration defect on a branch; do not bypass a failing migration or weaken its production policy to make CI green.

## Safety

No Production database, Auth, RLS, Storage, Vault, secrets, Edge Functions, Preview, or Production deployment is accessed or changed. No merge is included.
## CI result — 2026-12-28 (V103.94 baseline)

- Baseline run **52194192228** replayed the then-current 56 migrations; this is historical evidence for the V103.94 baseline only. The V103.96 branch updates the runner to expect 57 migrations and must produce a new CI run before this extension is considered verified.

## CI result — 2026-12-28

- Full replay workflow run **52194192228**: success.
- The run applied all 57 migrations in timestamp order and executed the post-replay SQL assertions (ledger count 57, required schema relations present, RLS enabled on applications, isolated backup artifacts present, direct authenticated SELECT on the application-fund junction denied, and direct authenticated EXECUTE on the low-level submit RPC denied).
- Existing curated PostgreSQL RLS regression workflow run **52194192243**: success.
- An earlier run exposed two harness defects before the successful run: shell quoting in the migration ledger insert and missing interactive stdin on the final assertion command. Both were corrected, and the successful run above used the corrected runner.

This upgrades the status from candidate to **clean PostgreSQL replay verified**. It does not upgrade the result to Supabase integration verified.
