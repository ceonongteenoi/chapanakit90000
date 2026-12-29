# V104.10 — Audited Dashboard Aggregate RPC

**Status:** migration and disposable PostgreSQL fixture candidate. Not deployed or merged.

## Data contract

The RPC returns only:
- total applications;
- applications created in the selected calendar month;
- canonical status totals for submitted, under review, approved, rejected, cancelled and draft;
- count of applications without a canonical tambon;
- grouped counts keyed by canonical tambon UUID and canonical tambon name.

It does not select or return applicant JSON, names, national IDs, contact details, application numbers, row UUIDs, funds, beneficiaries, or per-application identifiers. The channel chart is intentionally deferred: channel currently exists only inside applicant_data and must not be read for aggregation.

## Authorization

- Actor identity is derived only from auth.uid().
- The function locks the current active profile FOR SHARE.
- Admin has the same unconditional cross-tambon read as the final V67 application SELECT policy.
- Registrar requires effective applications.read and is always scoped to the current profile tambon. A caller-supplied different tambon is denied.
- Treasurer, Executive, Auditor, Collector, Member, inactive profiles and unknown actors are denied.
- Permission overrides are evaluated through the canonical private.v67_has_permission helper for Registrar.
- Each invocation is freshly authorized, including repeated request IDs. There is no cached aggregate response.

## Time semantics

The caller provides a calendar month and IANA timezone. Month boundaries are converted to timestamptz and counted with a half-open interval [month_start, next_month_start). Invalid timezone and out-of-range month are rejected. The application dashboard should use Asia/Bangkok unless a separately approved configuration changes the business timezone.

## Audit and privilege boundary

Allow/deny outcomes are written to a private RLS-enabled audit table. Direct table and sequence privileges are revoked from API roles. The RPC uses an empty search_path, fully qualified relations, SECURITY DEFINER, and only authenticated EXECUTE. It never trusts a client-supplied actor, role, permission or tambon identity.

## Validation

tests/postgres/v10410-audited-dashboard-aggregate.sql runs after the reviewed V67 migration replay and V103.95/V103.96/V104.00 synthetic fixtures. It covers:
- Admin cross-tambon aggregation and optional Admin tambon filter;
- Registrar current-tambon scope and denial of scope widening;
- explicit false permission override;
- Treasurer, Executive, Auditor, inactive and unknown actor denial;
- same-request re-authorization after tambon reassignment;
- Asia/Bangkok versus UTC month-boundary behavior;
- invalid timezone/month;
- aggregate-only output and private audit/sequence/function privileges.

This is PostgreSQL fixture evidence only. It does not prove GoTrue JWT, PostgREST, Supabase Edge Function, browser client, or live Supabase integration behavior.

## Release boundary

No Supabase connection, live DB/Auth/RLS/Vault/secrets, real data, Preview deployment, Production deployment, or merge. The dashboard is not wired to this RPC. Edge Function and browser client remain separate increments.
