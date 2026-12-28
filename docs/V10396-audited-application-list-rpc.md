# V103.96 — Audited application list RPC

**Status:** branch candidate; must pass full migration replay and the V103.96 synthetic regression fixture before considered validated.  
**Data boundary:** disposable PostgreSQL only. No Supabase project, Production data, secrets, Auth users, or deployment are accessed.

## Implementation

Adds `public.v10396_read_application_list` on the canonical V67 schema.

- Actor identity comes only from `auth.uid()`.
- Every invocation re-reads current active profile role, current tambon, and `private.v67_has_permission('applications.read')`; no cached response or idempotent replay path can skip authorization.
- Only Admin and Registrar are accepted. The generic Executive/Auditor permission matrix does not broaden the final application-read policy.
- Explicit `applications.read=false` overrides are honored for non-Admin roles. The canonical V67 helper checks Admin first and always grants Admin, even when an override is present; V103.96 preserves that established behavior.
- Registrar is forcibly scoped to the current profile tambon; a caller-supplied different tambon is denied. Admin may filter by tambon.
- Optional status filter is allowlisted; page size is 1–100 and offset is bounded to 0–5000.
- Funds are read through canonical `v67_application_funds` joined to `v67_funds`; no legacy name or JSON fund inference.
- DTO is an explicit allowlist: application ID/number, status, tambon, submitted/created/updated timestamps, applicant display name, and canonical fund IDs/names.
- It never returns raw `applicant_data`, full ID, phone, date of birth, address, beneficiary data, documents, signatures, OCR, or health answers.
- Each allow/deny invocation is appended to a private server-only audit table. Authenticated users have no direct table or sequence privileges.
- Same request ID is not a cache key: every replay is freshly authorized and audited, so deactivation or tambon reassignment takes effect immediately.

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

## Known limitations / release gates

- This is PostgreSQL migration replay plus synthetic function tests, not GoTrue/PostgREST or Supabase Edge Function integration.
- No caller-JWT Edge Function wrapper is included in this increment.
- No live migration, Supabase secret, Vault, RLS, Storage, Auth, Preview, or Production change is made.
- Applicant national ID remains plaintext in legacy `v67_applications.applicant_data` under V103.69. This RPC avoids returning it, but does not fix encryption-at-rest; that remains a release blocker.
- Full PII reveal, beneficiary PII, document/signature upload, age/bylaw configuration, and application submission integration remain separate release blockers.
