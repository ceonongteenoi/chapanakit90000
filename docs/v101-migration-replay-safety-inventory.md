# V101.29 — Migration Replay Safety Inventory

Status: repository-only safety inventory. This is not a migration runner and applies no SQL.

## Why this gate is necessary

The repository contains 59 SQL migration files but no `supabase/config.toml`. A blind replay of every migration into a disposable PostgreSQL instance is not safe: some migrations import data from `public.kv`, create default fund/profile records, or explicitly back up and delete operational rows. A test database is still a real database from the perspective of the SQL it executes; "isolated" does not make an unreviewed reset script safe to run against a connected environment.

## Migration classes

The regression test classifies every migration path into exactly one of:

- `schema_or_policy`: DDL, indexes, functions, triggers, grants, or policies, without intentional business/reference seed rows.
- `reference_seed`: the V67 core migration creates the four fixed tambon reference rows (`BAN_LAO`, `NONG_BUA`, `PA_FAEK`, `DON_TAN`) with `ON CONFLICT DO NOTHING`. The test asserts that this migration does not seed members, funds, profiles, payments, or applications.
- `seed_data`: inserts default funds and profiles. Requires a controlled fixture and must not be used to seed authoritative production values.
- `synthetic_import`: imports legacy test members, payments, applications, claims, expenses, and levy rounds from `public.kv`. Must never be replayed against a database containing real operational data.
- `backup_only`: creates a backup table from existing data. Requires explicit environment review and can copy personal or financial data.
- `destructive_reset`: backs up then updates/deletes operational member, payment, claim, application, levy, and expense records. Never run as part of an automated migration replay or CI setup.

## Explicitly blocked migrations

| Migration | Classification | Reason |
|---|---|---|
| `20261129150514_v67_seed_funds_profiles_and_indexes.sql` | seed_data | Inserts default F1–F4 funds and derives profiles from auth metadata; those values are not approved authoritative fund configuration. |
| `20261129152135_v67_import_synthetic_members_and_payments.sql` | synthetic_import | Imports synthetic member and payment rows from legacy `public.kv`. |
| `20261129152303_v67_import_synthetic_applications_and_claims.sql` | synthetic_import | Imports synthetic applications, claims and beneficiaries from legacy `public.kv`. |
| `20261129152333_v67_import_synthetic_expenses_and_levy_rounds.sql` | synthetic_import | Imports synthetic expenses and levy rounds and changes claim approval timestamps. |
| `20261208030018_backup_and_reset_test_records_20261208.sql` | destructive_reset | Copies existing records, updates expense references, then deletes payments, levy rounds, claims, applications and members. |
| `20261217074016_backup_legacy_kv_before_migration_20261217.sql` | backup_only | Copies the full legacy key/value table into a maintenance backup schema. |

## New migration classification

| Migration | Classification | Reason |
|---|---|---|
| `20261220120000_v10160_nonforgeable_member_fund_correction.sql` | schema_or_policy | Adds a private transaction-bound one-use capability and an Admin correction RPC. Candidate only; tested in disposable PostgreSQL 17 and not approved for Production. |
| `20261220133000_v10163_admin_correction_idempotency.sql` | schema_or_policy | Adds the versioned idempotent Admin correction RPC and revokes the legacy non-idempotent grant. Candidate only; tested in disposable PostgreSQL 17 and not approved for Production. |
| `20261223120000_v10360_treasurer_fund_assignments.sql` | schema_or_policy | Adds private per-user Treasurer fund assignments, Admin-only grant/revoke/history RPCs, and exact assignment-scoped RLS policies. Candidate only; tested in disposable PostgreSQL 17 and not approved for Production. |
| `20261223140000_v10366_application_fund_links.sql` | schema_or_policy | Adds a server-only many-to-many application/fund junction, exact legacy-key backfill, and quarantine for unmapped/ambiguous/malformed selections. Candidate only; tested in disposable PostgreSQL 17 and not approved for Production. |
| `20261223150000_v10367_document_fund_scope.sql` | schema_or_policy | Adds private document/fund links from exact claim, application, or single active member-fund parents; quarantines ambiguous/unmapped documents and requires an exact unique Storage bucket/path metadata match for scoped reads. Candidate only; tested in disposable PostgreSQL 17 and not approved for Production. |
| `20261224100000_v10368_atomic_application_submit.sql` | schema_or_policy | Adds an authenticated, permission-checked RPC that inserts an application and all selected eligible fund links in one transaction; rejects inactive, central, collection-only, duplicate, and cross-tambon funds. Candidate only; not approved for Production. |
| `20261224120000_v10369_application_submit_api.sql` | schema_or_policy | Corrects central four-tambon fund eligibility, adds exact legacy-key/tambon mapping for authenticated application submission, and generates server-side Buddhist-year application numbers. Candidate only; not approved for Production. |
| `20261224130000_v10377_restrict_direct_atomic_submit_rpc.sql` | schema_or_policy | Revokes direct API execution of the low-level atomic submit RPC while retaining the canonical authenticated wrapper. Candidate only; tested in disposable PostgreSQL and not approved for Production. |
| `20261228100000_v10396_audited_application_list_rpc.sql` | schema_or_policy | Adds a minimized, bounded application list RPC with per-call authorization, current Registrar tambon scope, private allow/deny audit, and canonical fund joins. Candidate only; tested in disposable PostgreSQL and not approved for Production. |

## Runtime harness blockers discovered

A plain PostgreSQL container is not a drop-in Supabase test environment for the full migration set:

1. The earliest legacy migration writes to `storage.buckets`, creates policies on `storage.objects`, and alters the `supabase_realtime` publication. Those Supabase-managed schemas/publication are not provisioned by vanilla PostgreSQL.
2. The same migration revokes privileges on `public.rls_auto_enable()`, but repository-wide code search finds only that revoke statement, not a migration that defines the function. Its origin must be identified before replaying the legacy chain.
3. V67 core/security SQL depends on `auth.users`, `auth.uid()`, the Supabase database roles, and `extensions.digest` (pgcrypto). A test bootstrap must define or provide these explicitly.
4. The V67 core migration seeds four fixed tambon reference rows; this is now separately classified and guarded above.
5. No `supabase/config.toml` or local Supabase bootstrap is present to prove the intended platform versions and service schemas.

Therefore, do not claim that replaying the current full migration set is a valid runtime test. The repository now has a hand-reviewed disposable PostgreSQL 17 workflow at `.github/workflows/v101-postgres-rls-runtime.yml`. It provisions an ephemeral database, supplies a minimal Auth compatibility shim, applies a selected migration slice, and exercises synthetic role/JWT-claim cases. It is deliberately not a full Supabase stack: it does not run GoTrue, PostgREST, Storage, or the Supabase gateway. The six blocked migrations remain excluded from the runtime slice.

The V101.60 correction candidate is classified as `schema_or_policy` and has its own Node and PostgreSQL regression tests in that workflow. A passing run proves behavior only for the reviewed PostgreSQL slice and fixture roles; it does not prove deployed Supabase/PostgREST behavior or authorize Production migration.

## Safe next step

1. Keep the classification test as a CI guard so newly added migration files cannot silently bypass review.
2. Keep the existing no-cost, ephemeral PostgreSQL 17 workflow restricted to its reviewed migration slice; expand it only after reviewing new dependencies.
3. Start with a reviewed migration slice and synthetic fixtures created only inside the disposable test database. Do not run the six blocked migrations.
4. Never pass Production credentials, Supabase service-role keys, or any real user data into CI.
5. Do not create paid infrastructure. GitHub Actions source tests are not a substitute for PostgreSQL RLS runtime tests.

## Scope and guarantees

The accompanying Node test checks inventory completeness, the known blocked migration contents, and the fixed reference seed. The separate PostgreSQL 17 workflow executes a selected SQL slice against synthetic fixtures; neither test proves live Supabase/PostgREST behavior.

No SQL migration, Supabase write, schema/RLS/Auth change, Edge Function deployment, Preview deployment, Production deployment, or merge is included.


## V101.65 addition

- `20261220150000_v10165_revoke_legacy_admin_correction_service_role.sql` — narrow schema privilege correction; CI reproduces Production's `postgres/public` default function ACL and verifies the legacy RPC is fully revoked while V2 remains authenticated-only.


## V104.00 addition

- `20261228120000_v10400_audited_application_review_rpc.sql` — `schema_or_policy`. Adds the canonical V67 application review RPC, private allow/deny audit records, current profile/permission/tambon re-authorization, and a minimized review DTO. Candidate only; validated in disposable PostgreSQL 17 and not approved for Production.
\n\n## V104.10 addition\n\n- `20261229100000_v10410_audited_dashboard_aggregate_rpc.sql` — `schema_or_policy`. Adds an audited aggregate-only RPC; returns counts and canonical tambon groups without applicant data or per-application identifiers. Candidate only; not approved for Production.\n