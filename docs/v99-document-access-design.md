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
