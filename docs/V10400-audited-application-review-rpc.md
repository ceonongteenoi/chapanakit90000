# V104.00 — Audited application review RPC on canonical V67 schema

**Status:** migration + disposable PostgreSQL fixture candidate. Not applied to Supabase and not deployed.

## Purpose

V103.96 provides the minimized application list. Opening an application requires a separate detail/review boundary; the list DTO must not be expanded with arbitrary applicant JSON. V104.00 adds a narrowly scoped server-side review RPC against the actual V67 schema.

## Authorization and audit

- Actor is derived only from `auth.uid()`; caller-supplied actor IDs are not accepted.
- Requires an active `v67_profiles` row and locks it `FOR SHARE` for the duration of the read.
- Matches the final V67 application SELECT policy: Admin is allowed by the Admin branch; Registrar must pass `private.v67_has_permission('applications.read')` and can read only an application in the currently assigned tambon.
- Treasurer, Executive, Auditor, inactive, unknown, and out-of-scope actors are denied.
- Only purpose `application_review` is currently accepted.
- Locks the target application `FOR SHARE` while constructing the DTO.
- Every invocation/replay rechecks current authorization. Request ID is audit correlation, not a cached-response key.
- Writes allow/deny events to a private audit table. Authenticated callers have no direct table or sequence access.
- Denial response is intentionally generic and does not reveal whether an application exists outside the caller's scope.

## Minimized review DTO

The RPC returns only:
- Application identity, number, status, tambon name/ID and timestamps.
- Applicant prefix/name, date of birth, phone, address, moo, tambon, consent flag, and the last four digits of the applicant ID only.
- Up to ten normalized fund ID/name links from `v67_application_funds`.
- Up to ten beneficiary display names, relationships and age values.

It never returns:
- Raw `applicant_data` or full applicant ID.
- Beneficiary ID or phone.
- Health declarations/answers.
- Card/document blobs, signatures, OCR output, arbitrary JSON, internal notes or fee/payment payloads.

The last-four value is derived from the existing plaintext `applicant_data.idc` field. This reduces response exposure but does **not** fix the V103.69 plaintext-at-rest blocker.

## Tests

`tests/postgres/v10400-audited-application-review.sql` uses synthetic Auth identities and synthetic application records. It checks Admin cross-tambon review, Admin behavior with an explicit false permission override, Registrar same-tambon access, out-of-scope denial, Registrar permission override denial, Treasurer/inactive/unknown denial, purpose allowlist, PII minimization, private audit ACLs, and re-authorization after profile deactivation.

The full disposable PostgreSQL replay runner now expects 58 migrations and applies the V104.00 fixture after V103.95/V103.96. Full replay and the V104.00 fixture passed in CI run [#52317916883](https://github.com/ceonongteenoi/chapanakit90000/actions/runs/52317916883); the log confirms all 58 migrations were applied.

## Integration limits and release gates

- Full migration replay is PostgreSQL compatibility-shim validation, not GoTrue/PostgREST integration.
- No Edge Function handler is added yet; browser must not call this RPC directly or display raw database errors.
- No real Supabase migration, Auth, RLS, Vault, Storage, secrets, or data are changed.
- No Preview/Production deployment or merge.
- Keep full-ID reveal, health review, document/signature viewing, print and exports disabled until each has its own audited purpose-bound endpoint.
- Do not enable additional Production roles until the V103.69 plaintext-at-rest issue and broad legacy browser reads are remediated.
