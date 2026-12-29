# V104.19 — Audited Application Number Search RPC

**Status:** repository-only SQL candidate; tested only in disposable PostgreSQL CI after the full migration chain.

## Search policy

This increment deliberately supports **application-number prefix search only**. It does not search applicant names, national ID, phone, address, beneficiaries or arbitrary \`applicant_data\`. Those fields remain excluded because the legacy application JSON still contains plaintext personal data and a separate encrypted lookup contract is not yet integrated into the canonical schema.

## RPC contract

- Function: \`public.v10419_search_applications_by_number(p_request_id, p_query, p_limit)\`.
- Query is trimmed and uppercased; length must be 3–40 characters.
- SQL wildcard characters \`%\`, \`_\`, backslash and whitespace are rejected; caller cannot submit an unbounded wildcard search.
- Prefix match uses \`upper(application_no)\` with a matching text-pattern index.
- Results are bounded to 1–20 and contain only application UUID, application number, canonical status, canonical tambon UUID, submitted timestamp and created timestamp.
- No applicant name, national-ID suffix, phone, raw JSON, beneficiary fields, files, signature, OCR or health data is returned.

## Authorization and audit

- Actor identity comes only from \`auth.uid()\`.
- Active Admin/Registrar profile is required.
- Effective \`applications.read\` permission is checked on every invocation.
- Registrar results are restricted to the current profile tambon; no caller-supplied tambon filter exists.
- Allow and deny outcomes are written to a private audit table. Direct audit-table access is revoked.
- RPC execution is revoked from PUBLIC, anon and service_role; authenticated callers receive only the wrapper grant.

## Validation

- Synthetic PostgreSQL fixture covers Admin cross-tambon search, Registrar current-tambon scope, explicit permission denial, Treasurer/inactive/unknown actor denial, short/wildcard/over-limit query denial, PII exclusion and private audit privileges.
- Full disposable PostgreSQL replay now inventories 60 migrations and runs the V104.19 fixture after V104.10.
- This is not a hosted Supabase Auth/PostgREST integration test.

## Not included

No Edge Function, browser client or command-palette integration is included yet. Do not restore local application number/name/ID search as a fallback. Subsequent increments must add a caller-JWT Edge handler, browser client, cross-layer contract and only then restore application-number search in the command palette.

No live Supabase connection, production data, secrets, migration execution against a hosted project, main merge, or Preview/Production deployment.
