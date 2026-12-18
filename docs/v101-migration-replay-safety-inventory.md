# V101.29 — Migration Replay Safety Inventory

Status: repository-only safety inventory. This is not a migration runner and applies no SQL.

## Why this gate is necessary

The repository contains 45 SQL migration files but no `supabase/config.toml`. A blind replay of every migration into a disposable PostgreSQL instance is not safe: some migrations import data from `public.kv`, create default fund/profile records, or explicitly back up and delete operational rows. A test database is still a real database from the perspective of the SQL it executes; "isolated" does not make an unreviewed reset script safe to run against a connected environment.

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

## Runtime harness blockers discovered

A plain `postgres:16` container is not a drop-in Supabase test environment for this migration set:

1. The earliest legacy migration writes to `storage.buckets`, creates policies on `storage.objects`, and alters the `supabase_realtime` publication. Those Supabase-managed schemas/publication are not provisioned by vanilla PostgreSQL.
2. The same migration revokes privileges on `public.rls_auto_enable()`, but repository-wide code search finds only that revoke statement, not a migration that defines the function. Its origin must be identified before replaying the legacy chain.
3. V67 core/security SQL depends on `auth.users`, `auth.uid()`, the Supabase database roles, and `extensions.digest` (pgcrypto). A test bootstrap must define or provide these explicitly.
4. The V67 core migration seeds four fixed tambon reference rows; this is now separately classified and guarded above.
5. No `supabase/config.toml` or local Supabase bootstrap is present to prove the intended platform versions and service schemas.

Therefore, do not claim that replaying the current 45-file chain is a valid runtime test. A future PostgreSQL suite must first choose and document a minimal, hand-reviewed migration slice, provision only the required Supabase-compatible test primitives in an ephemeral database, and prove that blocked data migrations cannot enter the execution list. It must test actual SQL behavior under distinct database roles and JWT claim settings; source-string assertions alone are not RLS verification.

## Safe next step

1. Keep the classification test as a CI guard so newly added migration files cannot silently bypass review.
2. Build a no-cost, ephemeral PostgreSQL test only after a reviewed bootstrap plan supplies the required auth roles, schemas, extensions, and dependencies.
3. Start with a reviewed migration slice and synthetic fixtures created only inside the disposable test database. Do not run the six blocked migrations.
4. Never pass Production credentials, Supabase service-role keys, or any real user data into CI.
5. Do not create paid infrastructure. GitHub Actions source tests are not a substitute for PostgreSQL RLS runtime tests.

## Scope and guarantees

The accompanying Node test checks inventory completeness, the known blocked migration contents, and the fixed reference seed. It does not execute SQL, validate PostgreSQL syntax, or prove live RLS/PostgREST behavior.

No SQL migration, Supabase write, schema/RLS/Auth change, Edge Function deployment, Preview deployment, Production deployment, or merge is included.
