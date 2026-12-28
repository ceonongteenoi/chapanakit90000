# V103.96 — Audited application list RPC

**Status:** branch candidate; full migration replay and the V103.96 synthetic regression fixture passed in CI. Review/merge and Supabase integration are still pending.  
**Data boundary:** disposable PostgreSQL only. No Supabase project, Production data, secrets, Auth users, or deployment are accessed.

## Implementation

Adds `public.v10396_read_application_list` on the canonical V67 schema.

- Actor identity comes only from `auth.uid()`.
- Every invocation locks and re-reads the current active profile role and tambon; Registrar permission is checked with `private.v67_has_permission('applications.read')`. No cached response or idempotent replay path can skip authorization.
- Only Admin and Registrar are accepted. The generic Executive/Auditor permission matrix does not broaden the final application-read policy.
- Authorization matches the final application SELECT policy: Admin is allowed by the policy's first branch; Registrar must pass `private.v67_has_permission('applications.read')` and current-tambon scope. The helper itself honors explicit overrides before role defaults, so a false Registrar override denies access.
- Applicant display name is capped at 160 characters, application number at 80 characters, fund name at 120 characters, and each application returns at most 10 funds.
- Registrar is forcibly scoped to the current profile tambon; a caller-supplied different tambon is denied. Admin may filter by tambon.
- Optional status filter is allowlisted; page size is 1–100 and offset is bounded to 0–5000.
- Funds are read through canonical `v67_application_funds` joined to `v67_funds`; no legacy name or JSON fund inference.
- DTO is an explicit allowlist: application ID/number, status, tambon, submitted/created/updated timestamps, applicant display name, and canonical fund IDs/names.
- It never returns raw `applicant_data`, full ID, phone, date of birth, address, beneficiary data, documents, signatures, OCR, or health answers.
- Each allow/deny invocation is appended to a private server-only audit table. Authenticated users have no direct table or sequence privileges.
- The request ID is audit correlation, not a cache key: every replay is freshly authorized and audited, so deactivation or tambon reassignment takes effect immediately. The active profile row is locked for the duration of the read.

## Regression fixture

The V103.96 fixture runs after the full 57-migration replay and V103.95 RLS fixture in disposable PostgreSQL. It uses synthetic identities and rows only.

Coverage:
- Admin cross-tambon list.
- Registrar current-tambon scope and attempted cross-tambon filter.
- Explicit permission override denial.
- Treasurer, inactive Registrar, and unknown actor denial.
- Redaction of a synthetic ID marker and exclusion of raw applicant JSON.
- Canonical application-fund junction aggregation.
- Replaying the same request after profile deactivation is denied and produces a second audit event.
- Direct authenticated access to the private audit table is denied.
- Final-policy semantics are preserved: Admin remains allowed through the Admin branch; Registrar with explicit `applications.read=false` is denied.

## Known limitations / release gates

- This is PostgreSQL migration replay plus synthetic function tests, not GoTrue/PostgREST or Supabase Edge Function integration.
- No caller-JWT Edge Function wrapper is included in this increment.
- No live migration, Supabase secret, Vault, RLS, Storage, Auth, Preview, or Production change is made.
- Applicant national ID remains plaintext in legacy `v67_applications.applicant_data` under V103.69. This RPC avoids returning it, but does not fix encryption-at-rest; that remains a release blocker.
- Full PII reveal, beneficiary PII, document/signature upload, age/bylaw configuration, and application submission integration remain separate release blockers.


## CI result — 2026-12-28

- Baseline full 57-migration replay plus V103.95/V103.96 fixtures: **success**, run [#52260710446](https://github.com/ceonongteenoi/chapanakit90000/actions/runs/52260710446).
- After the authorization/locking correction, updated full replay plus V103.95/V103.96 fixtures: **success**, run [#52261998775](https://github.com/ceonongteenoi/chapanakit90000/actions/runs/52261998775).
- Updated curated V101 PostgreSQL RLS smoke: **success**, run [#52261998841](https://github.com/ceonongteenoi/chapanakit90000/actions/runs/52261998841).
- Migration replay safety inventory: **success**, run [#52260710453](https://github.com/ceonongteenoi/chapanakit90000/actions/runs/52260710453).
- Existing curated V101 PostgreSQL RLS smoke run [#52260710405](https://github.com/ceonongteenoi/chapanakit90000/actions/runs/52260710405) attempt 1 hit an unrelated V101.63 fixture setup issue (empty synthetic relationship UUID); a failed-job-only rerun is pending. V103.96's full-replay fixture itself passed.
