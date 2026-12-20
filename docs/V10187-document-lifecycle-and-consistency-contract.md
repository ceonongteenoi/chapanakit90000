# V101.87 — Normalized document lifecycle and consistency contract

Status: design contract and source regression tests only. This is not an implementation and does not authorize any Production change.

## Evidence baseline

- `public.v67_documents` currently has one of three nullable parent references: `member_id`, `application_id`, or `claim_id`.
- A check constraint requires exactly one parent reference.
- The three parent foreign keys use `ON DELETE CASCADE`.
- Metadata stores `document_type`, `storage_bucket`, `storage_path`, `mime_type`, `file_size`, `uploaded_by`, and `created_at`.
- Existing application uploads still use the legacy KV blob namespace `docs/b/<hash>`; the reviewed `index.html` has no normalized `v67_documents` CRUD path.
- The current Storage object policy is separate from metadata-table RLS. A database parent cascade does not, by itself, delete or reconcile a private Storage object.

These are repository-source observations. They do not establish which migrations or policies are active in Production.

## Proposed lifecycle (design only)

| Phase | Required behavior | Failure / recovery invariant |
|---|---|---|
| 1. Validate intent | Authenticate actor; resolve allowed document type, parent type, parent ID, fund/tambon scope, MIME and original size | Reject before upload when parent or actor scope is invalid |
| 2. Reserve upload | Create a short-lived upload intent bound to actor, exact parent, type, expected object key and expiry | Reservation must not grant broader read access; expired reservations cannot be reused |
| 3. Upload bytes | Upload to a private, non-legacy namespace using a server-authorized object key | A failed or partial upload cannot create a visible metadata row |
| 4. Finalize metadata | Verify object exists and matches expected bucket/key/size/type; insert metadata under the same authorization contract | Finalization is idempotent; duplicate/replayed finalize cannot create duplicate rows |
| 5. Read/download | Authorize metadata row and parent scope before issuing a short-lived signed URL | Never authorize by knowing a path or hash alone; do not expose permanent public URLs |
| 6. Replace | Upload a new object, finalize its metadata, then retire the old object only after successful commit | Failure preserves the previous usable document; no overwrite of an unrelated parent |
| 7. Retain/archive | Preserve financial and audit evidence according to retention rules; mark logical status rather than silently removing history | Retention decision is explicit and auditable |
| 8. Parent closure/deletion | Apply explicit parent lifecycle rules; reconcile metadata and object storage | Parent cascade must not silently leave untracked Storage objects |
| 9. Cleanup | Delete only verified orphan objects after a grace period and a read-only reconciliation pass | Cleanup is idempotent, logged, and never sweeps legacy `docs/b/<hash>` objects |

## Consistency model

The database transaction cannot atomically commit a Postgres row and a Supabase Storage object as one distributed transaction. The implementation therefore needs an explicit state machine or upload-intent/outbox pattern. A safe candidate is:

- `pending`: upload intent exists; no user-visible document.
- `uploaded`: object exists and awaits metadata finalization.
- `active`: metadata is committed and object verified.
- `retiring`: replacement or retention workflow has been approved; new version is already active where applicable.
- `deleted` / `archived`: logical lifecycle state, with physical object disposition handled by a separate audited worker.

This state model is proposed only. The current `v67_documents` schema does not contain these lifecycle columns and must not be assumed to support them.

## Critical parent-delete risk

All three current metadata parent FKs cascade on parent deletion. If a parent row is hard-deleted, its metadata row can disappear while its Storage object remains. The current object policy does not establish a metadata-to-object cascade or cleanup trigger. This creates a potential orphan-object consistency problem; it is not evidence that a Production orphan exists.

Do not solve this by adding a trigger that calls Storage over HTTP inside a database transaction. Use a durable cleanup/outbox record or a scheduled reconciliation process, with exact object ownership and grace-period checks.

## Access invariants

- Metadata authorization and object authorization must agree on actor, role, parent, tambon, fund and document category.
- Admin has broad application authority but exceptional correction/deletion remains reasoned and audited.
- Non-Admin staff remain limited to their assigned tambon/fund scope.
- Member access is limited to their own authorized records.
- Registrar/Treasurer metadata read scope must be explicitly aligned with object access before rollout.
- Auditor scope must be explicitly defined; do not silently infer global object access from metadata SELECT.
- A signed URL is a bearer capability until expiry; issue only after authorization and keep expiry short.
- Legacy `docs/b/<hash>` must remain on its separately documented compatibility path until a verified migration is approved.

## Required test matrix before implementation

1. Upload intent: missing actor, inactive actor, invalid parent, cross-tambon, cross-fund, unsupported type, oversized file, MIME mismatch, expired intent.
2. Finalize: missing object, wrong bucket/key, wrong size/type, replay, duplicate finalize, concurrent finalize, metadata insert failure.
3. Read: all roles, own versus other member, same versus different tambon/fund, revoked role, inactive parent, guessed object path, expired signed URL.
4. Replace: upload failure, metadata failure, concurrent replacement, old object preserved until new version active.
5. Parent lifecycle: member/application/claim soft close, hard delete attempt, FK cascade behavior, cleanup queue durability.
6. Cleanup: orphan candidate detection, grace period, legacy namespace exclusion, object changed after scan, repeated cleanup, audit failure.
7. Legacy regression: current KV blob upload/download/fallback must continue unchanged.

Run integration tests only in an approved disposable Supabase environment with synthetic users and files. Static tests are not proof of RLS, JWT, PostgREST or Storage runtime behavior.

## Explicit non-actions

No application code, SQL migration, RLS policy, Storage policy, bucket configuration, Edge Function, Auth setting, secret, Storage object or Production data was changed. No Vercel Preview or deployment was run. No PR merge is requested by this design contract.
