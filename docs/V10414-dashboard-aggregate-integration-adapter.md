# V104.14 — Dashboard Aggregate Integration Adapter

**Status:** isolated UI-facing adapter candidate; not wired into \`index.html\`.

## Scope

- Composes the V104.12 caller-JWT browser client.
- Generates a fresh UUID audit request ID for each aggregate read.
- Accepts only a first-of-month date, bounded timezone string and optional tambon UUID.
- Maps the aggregate DTO to an immutable dashboard view model.
- Revalidates counts, month/timezone correspondence, unique tambon IDs and bounded row count.
- Exposes only a read operation; no cache, storage, applicant-level data, legacy fallback or mutation path.

## Validation

Synthetic Node tests cover request mapping, request-ID uniqueness, invalid input, immutable result mapping, malformed DTO rejection, factory configuration and absence of legacy storage/fallback paths. The V104.12 mocked browser-client suite also runs.

## Not activated

This adapter is not imported by \`index.html\`. Dashboard KPI and monthly summaries continue to use the existing application state until a separate UI migration is reviewed. The V104.10 SQL RPC and V104.11 Edge Function remain repository candidates and are not deployed to Supabase.

## Safety boundary

No hosted Supabase connection, live migration, Auth/RLS/Vault/secret change, real data access, merge to \`main\`, or Preview/Production deployment. No changes to the current Dashboard UI in this increment.
