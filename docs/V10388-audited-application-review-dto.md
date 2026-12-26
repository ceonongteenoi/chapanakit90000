# V103.88 — Audited application review DTO

Status: disposable PostgreSQL contract candidate only. No live migration, Supabase schema change, endpoint deployment, or browser integration.

## Purpose

The current frontend V67Adapter selects the entire `v67_applications.applicant_data` JSONB and maps it into `S.apps[].data`. That data is later serialized by the browser's normal state save path. Removing the field directly would break the existing application review UI, so a server-side replacement contract is required first.

## Candidate RPC

`public.v10388_read_application_review_dto(application_id, request_id)`

- Derives actor identity from `auth.uid()`; never accepts a client-supplied actor ID.
- Locks and rechecks the current active profile and application row for the duration of the read.
- Allows Admin; allows Registrar only with `applications_read=true` and matching tambon.
- Denies Treasurer, inactive profiles, missing profiles, and out-of-tambon Registrar.
- Writes an append-only allow/deny audit event before returning.
- Returns only the allowlisted application review DTO: summary, applicant contact/address fields, last-four ID mask, selected fund keys, and limited beneficiary fields.
- Does not return raw `applicant_data`, full applicant/beneficiary ID, health answers, card/document blobs, signatures, OCR payloads, or arbitrary JSON.
- Direct access to the audit table is revoked; authenticated callers can execute only the DTO RPC.

## Test coverage

Disposable PostgreSQL fixture exercises Admin, same-tambon Registrar, out-of-scope Registrar, and Treasurer. It checks the audit trail and verifies that full ID values and excluded payload fields do not appear in the DTO.

## Not yet complete

- This fixture is not a Production migration and its profile permission column is a test contract, not an assertion about the live schema.
- No live Supabase Auth/PostgREST integration test has run.
- The browser V67Adapter still directly reads `applicant_data`; this candidate does not remove that path or change localStorage, undo history, or backups.
- The application list/summary endpoint and frontend on-demand review flow still need implementation and integration tests.
- Do not merge or deploy until the real role/permission schema, audit retention, migration/rollback and frontend replacement are reviewed.

