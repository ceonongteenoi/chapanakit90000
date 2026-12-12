# V99 document-access staged design

Date: 2026-12-12  
Branch: `v99-neon-phase1-preview`  
Status: source-only Preview preparation; no Edge Function deployment, Storage policy change, or data migration has been performed.

## Confirmed current architecture

- The `docs` Storage bucket is private.
- Current Storage SELECT policy grants bucket-wide reads to `admin`, `treasurer`, `registrar`, and `auditor`; it does not bind an object to a `v67_documents` row or verify tambon/ownership.
- The `v67_documents` table stores `id`, optional `member_id` / `application_id` / `claim_id`, `storage_bucket`, `storage_path`, `mime_type`, `file_size`, `uploaded_by`, and `created_at`.
- Its current SELECT RLS policy is the authority for document-row visibility. It includes direct read branches for admin/executive/auditor, own-member visibility, and tambon-scoped registrar/treasurer/collector branches.
- The legacy V61 attachment flow stores opaque `b:<hash>` tokens in KV payloads and uploads objects using the token-derived path. That path is not inherently linked to `v67_documents.id` or `storage_path`.

## Preview source added

New function: `supabase/functions/v67-document-access/index.ts`

Contract:
- POST body: `{ "document_id": "<uuid>" }`
- Caller must provide a valid Supabase access token.
- The function reads `v67_documents` using the caller JWT and anon/publishable key, so the existing table RLS decides whether the caller can see the row.
- It accepts only rows whose bucket is exactly `docs` and whose stored path passes validation.
- The object path is read only from the authorized database row; caller-supplied paths are never accepted.
- A service-role client is created only after successful RLS row authorization and is used only to issue a signed URL for that exact object.
- Signed URL lifetime is fixed at 120 seconds.
- RLS-hidden and nonexistent document IDs return the same 404 response.
- Path validation rejects absolute paths, backslashes, control characters, empty path segments, and dot/dot-dot segments.

This function is not deployed. It is not yet wired into the frontend. The existing V61 direct Storage signing flow remains unchanged and is still subject to the current broad Storage policy. Do not treat the new function as an active protection until a separately approved rollout is completed.

## Important compatibility boundary

The new function can authorize only objects already represented by a valid `v67_documents` row with matching `storage_bucket='docs'` and `storage_path`. It does not automatically authorize legacy KV attachment tokens.

Before migrating legacy attachments:
1. Build a read-only inventory of object keys and corresponding KV tokens/record references.
2. Design a manifest that binds each legacy object to exactly one authorized record/document row.
3. Check for orphaned objects, duplicate mappings, missing objects, and ambiguous parent records.
4. Verify object counts and content checksums without moving or renaming objects.
5. Backfill document rows/manifest in an isolated staging project using synthetic or copied test data.
6. Run role, tambon, own-member, inactive-account, missing-row, wrong-bucket, malformed-path, and expired-link tests.
7. Keep a compatibility period; do not remove legacy download behavior until the migrated population is verified and a separate cutover is approved.

## Remaining security work

- Resolve whether per-account `documents.read` overrides should be enforced in the document table RLS policy. Current row policy does not consistently require this permission for staff role branches.
- Decide whether treasurer/collector document access and treasurer uploads are intended business rules; if yes, represent them explicitly in the permission matrix.
- Design upload authorization separately. Do not grant broad bucket-wide INSERT/UPDATE as a side effect of implementing signed downloads.
- Prepare, but do not apply, a Storage policy migration that removes unrestricted bucket-wide authenticated reads only after every supported download path uses the authorized document service.
- Test service-role signing in an isolated Supabase project. Static assertions do not prove runtime authorization.
- Add frontend integration only after the document row creation/upload contract and legacy mapping are agreed.

## Safety boundary

No Production database rows, Auth metadata, RLS policies, Storage policies, Storage objects, or Edge Functions were changed. No data was migrated, and no Production deployment was made.


## Read-only legacy inventory snapshot (2026-12-12)

A new aggregate-only query is available at `docs/v99-document-inventory-readonly.sql`. It returns counts only and does not reveal KV keys, object names, token values, file names, storage paths, or member details.

Verified against the connected project using the same query:
- KV rows: 14
- Legacy blob-token occurrences: 1 (1 unique token)
- Legacy tokens with a matching object in the private `docs` bucket: 1
- Legacy tokens missing an object: 0
- `v67_documents` rows: 0
- Objects in `docs`: 1
- Objects matched to a legacy token: 1
- Objects matched to a `v67_documents` row: 0
- Objects unmatched to either mapping: 0
- Duplicate document-path groups: 0
- Document rows without a parent record: 0

Interpretation: the current snapshot has one object accounted for by the legacy KV token mechanism, but no document manifest rows yet. It is not currently an unmapped/orphan object according to the aggregate check. Do not backfill it until its parent record and document type can be resolved unambiguously. The query intentionally does not reveal the token or object key.

## Inventory workflow added to Preview

- Query file: `docs/v99-document-inventory-readonly.sql`
- Contract test: `tests/v99-document-inventory-contract.test.mjs`
- CI workflow now runs the contract test alongside the existing V91 static regression checks.
- The query is strictly read-only and aggregate-only. It separates legacy token-to-object matches from document-row-to-object matches so the two authorization models cannot be conflated.

Next implementation step: design a staging-only manifest mapping table and a dry-run backfill validator. The validator must require a resolved parent record, one unique object, an allowed document type, a valid bucket/path pair, and a verified object existence result before any document row can be created. Do not create or backfill manifest rows in Production as part of this Preview work.


## Dry-run manifest validator added

- Validator: `scripts/v99-document-manifest-validator.mjs`
- Tests: `tests/v99-document-manifest-validator.test.mjs`
- The validator checks a proposed mapping manifest without connecting to Supabase or reading/writing files.
- Required controls: unique legacy token and object path, exact legacy path derivation, `docs` bucket, supported parent type, valid parent UUID, allowed document type and MIME type, positive file size, SHA-256 checksum, verified object existence, and explicitly resolved parent record.
- Diagnostics return only row indexes and fixed error codes. They do not echo tokens, object paths, UUIDs, file names, or member information.
- CI runs both the inventory SQL contract test and manifest validator test.

The validator is a preflight tool only. A successful validation does not create a manifest row, prove that a parent record is authorized, or perform a checksum against Storage. Those facts must be supplied by a trusted staging inventory process and verified separately.


## Proposed manifest storage model (design only; not applied)

Use the service-role-only lookup table proposal `public.v99_legacy_document_map` (see `docs/v99-legacy-document-map-proposal.sql`) with:
- `token_sha256` — SHA-256 digest of the legacy token; never store the raw `b:<hash>` token.
- `document_id` — foreign key to `public.v67_documents(id)`.
- `verified_at`, `verified_by` — audit fields for the staged mapping approval.
- `created_at` — mapping creation timestamp.

Security properties:
1. Keep direct `anon` / `authenticated` privileges revoked and RLS enabled; grant SELECT only to `service_role`. The browser must not query it. The public schema is used because the Edge Function uses the standard PostgREST client; verify the project's Data API and grants before applying.
2. The legacy resolver accepts a token, validates its syntax, hashes it, and uses a service-only lookup to obtain a candidate `document_id`.
3. The resolver then queries `v67_documents` with the caller JWT and publishable/anon key. That RLS read—not possession of the legacy token and not the manifest row—decides whether the caller may access the document.
4. Only after that user-scoped RLS check may a service-role client sign the `storage_path` from the authorized document row.
5. Return the same not-found response for unknown token, missing mapping, and RLS-hidden document to avoid disclosing record existence.

Do not create this table or resolver until the parent-record mapping, document-type classification, and staging tests are approved. The current inventory query and validator are preparation tools only.


## Legacy token resolver — source-only Preview addition

New Edge Function source: `supabase/functions/v67-document-legacy-access/index.ts`.

Contract:
- POST body accepts only `legacy_token`; no caller-supplied document ID, bucket, or storage path.
- Requires a valid caller access token and verifies it with Auth before privileged lookup.
- Validates the legacy token syntax and computes SHA-256 in the Edge Function. Raw tokens are neither stored nor logged.
- Uses the service-role client only to read `public.v99_legacy_document_map` by digest and, after caller-RLS authorization, sign the path.
- Treats the mapping result as an untrusted candidate. It then re-reads `v67_documents` with the caller JWT; the existing document-row RLS remains the authorization decision.
- Signs only the `storage_path` from the caller-authorized document row, restricted to bucket `docs`, with a 120-second URL.
- Unknown token, absent mapping, and RLS-hidden document return the same 404 message.

Proposed SQL: `docs/v99-legacy-document-map-proposal.sql` (not applied).
- Uses a public-schema table because the Edge Function's standard PostgREST client must be able to address it; access is restricted with RLS enabled, no anon/authenticated grants, and SELECT granted only to service_role.
- Stores only a unique SHA-256 digest, a unique FK to `v67_documents`, and verification audit fields.
- No RLS policy is created for browser roles. The proposal must be reviewed against the project's actual grants and Data API configuration before any application.

Static tests: `tests/v99-legacy-document-resolver.test.mjs` verify the required sequence (digest → mapping lookup → caller-JWT RLS read → signing), token/path input restrictions, and table privilege design. These checks do not replace runtime tests in an isolated staging project.

Important: this resolver is not deployed or connected to the frontend. The mapping table is not created. Existing legacy download behavior remains unchanged. Before rollout, verify the SQL against live grants, run isolated staging tests for allowed/denied roles and inactive accounts, and complete a controlled one-to-one mapping review for the existing object.
