# V103.96 — Audited application list DTO on canonical V67 schema

**Status:** implementation candidate; must pass clean full-migration replay and disposable actor tests. Not deployed.

## Implementation

- Adds `public.v10396_read_application_list(uuid,uuid,integer,integer)`, a caller-identity RPC using `auth.uid()`.
- Authorization is checked on every invocation and every replay: active profile required; Admin may read all or filter by tambon; Registrar requires `private.v67_has_permission('applications.read')` and is confined to the profile's current tambon. Executive, Auditor, Treasurer, and other roles are denied to match the final V67 application SELECT policy.
- Uses the actual `public.v67_applications`, `public.v67_tambons`, and normalized `public.v67_application_funds` relation. It does not assume `fund_ids` or `applicant_id_last4` columns.
- Response is an explicit allowlist: application ID/number, status, submitted/created/updated timestamps, tambon ID/name, applicant display name, and fund count. It never returns raw `applicant_data`, national ID, phone, address, DOB, beneficiary data, signatures, OCR or documents.
- Bounds pagination to 1–100 rows and offset 0–10,000.
- Records allow, deny, and request-ID conflict events in private server-only audit storage. The request ledger stores only a payload hash, never a cached DTO. Every replay re-authorizes and queries current data; an inactive or re-scoped actor cannot receive a previously returned list.
- RPC is executable by authenticated only; private ledger/audit tables have no API-role grants. No Service Role access path is added.

## Disposable tests

The V103.96 fixture runs after V103.95's four synthetic application rows and actor identities. It covers Admin list, Registrar scope, explicit false permission override, denied roles, response minimization, request replay after profile deactivation, private table grants, and allow/deny audit persistence.

## Security boundaries and limitations

- This is a PostgreSQL SECURITY DEFINER candidate, not yet validated against Supabase GoTrue/PostgREST JWT handling or Edge Function Origin/body limits.
- It returns applicant display name to authorized Admin/Registrar users; no other applicant fields are returned in the list DTO.
- The existing V103.69 submission path still stores the national ID inside `applicant_data.idc`. This RPC avoids returning that JSON but does not fix plaintext-at-rest, other readers, exports, backups, logs, or browser persistence.
- No encrypted PII reveal path is integrated into this list endpoint.
- Do not deploy this migration or expose the RPC until independent SQL/security review and Supabase integration tests pass.

## Safety

Only repository branch/CI artifacts are changed. No Supabase database, Auth, RLS, Storage, Vault, Edge Function deployment, Preview, Production, or real user data is accessed or changed.
