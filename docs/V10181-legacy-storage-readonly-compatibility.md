# V101.81 — Legacy Storage read-only compatibility and object inventory

Status: repository/source and aggregate metadata audit. No Storage object path or content was read. No runtime or Production configuration changed.

## Evidence collected (2026-12-20)

### Main branch source

- `SB.cfg.legacyKvDisabled` defaults to `true`; `sbSync()` returns before KV synchronization when this flag is true.
- The production-read path for an Admin can still call `loadLegacyKvReadOnly()` when normalized member/application data is empty.
- `loadLegacyKvReadOnly()` reads legacy KV rows excluding keys matching `b:*`, then calls `blobIn()` to resolve blob references.
- `blobIn()` calls `sbDownload()` for unresolved `@@b:<hash>` tokens. If Storage download fails, it attempts a fallback lookup from the legacy KV table.
- `sbDownload()` requests a signed URL with a 120-second expiry. It does not make the bucket public.
- The legacy upload function `sbUpload()` uses `x-upsert: true` and maps a token of the form `b:<hash>` to object name `b/<hash>`. The main source's final V100 Preview control layer forcibly sets `legacyKvDisabled=true`, replaces `sbAdminEnable` with a blocked action, and disables remote KV writes. The old upload helper remains in source but is not reachable through the guarded Admin UI in this build; do not treat it as an active production writer.
- The source has a single shared Storage upload/download implementation in the reviewed `index.html`; no `storage.from()` or `createSignedUrl()` SDK call was found in that file.
- The five currently deployed Edge Functions (`staff-admin`, `v67-user-admin`, `v70-sync`, `admin-users`, and `member-portal`) were inspected at their deployed source versions. No Storage API, bucket, signed-URL, upload, or download references were found in those function sources.
- This deployed-function inspection does not prove there are no external scripts, older deployment artifacts, or future code paths outside the reviewed set.

### Production aggregate metadata only

Read-only SQL returned:
- `storage.objects` rows for bucket `docs`: 1.
- `public.v67_documents` rows: 0.
- `v67_documents` rows with `storage_bucket='docs'`: 0.

No object names, object paths, object metadata, file contents, member rows, application rows, claims, payments, or other financial records were read. With zero document metadata rows, the single object cannot be mapped to a normalized document from current metadata. Its actual path and purpose remain unknown.

## Subsequent source/test evidence on main

The following work is present on the current `main` branch and narrows the remaining test gap:

- `docs/V10167-storage-file-flow-compatibility-inventory.md` inventories the four document/image flows: member intake card image, application attachments, payment proof at creation, and late payment-proof attachment. It separately identifies backup restore/import as a local data-import path, not a Storage upload.
- The same inventory records the current picker declarations and client behavior: intake card uses `image/*`; application attachments use `image/*,application/pdf` and allow up to five attachments; payment proof accepts images/PDF and has a 900 KB PDF cap; the shared uploader has no final MIME allowlist or payload-size enforcement. These are source declarations, not evidence of actual file types in Production.
- `tests/v10182-storage-synthetic-flow.test.mjs` executes the current `sbUpload()` and `sbDownload()` source with synthetic dependencies. It verifies the private `docs/b/<hash>` path, POST + upsert, MIME forwarding, decoded bytes, a simulated upload 403, the 120-second signed URL request, successful mocked download, missing signed URL, and a simulated download 403.
- `docs/V10182-synthetic-storage-flow-tests.md` correctly limits those results: the tests do not contact Supabase, prove Storage RLS, validate real JWT claims, exercise bucket configuration, or establish compatibility with the single Production object.
- `docs/V10186-legacy-document-flow-mapping-audit.md` establishes that the existing legacy blob namespace is separate from normalized `v67_documents`. It identifies application attachments as the only reviewed flow that naturally aligns with an existing normalized parent; payment proof has no `payment_id` parent in the current document schema and must not be misclassified as a member/application/claim document.

### Remaining gaps in the synthetic test evidence

- The signed URL test verifies that the client requests a 120-second expiry; it does not wait for or verify real expiration.
- The 403 tests simulate a denial response; they do not prove which role is denied by deployed Storage RLS or test actual JWT claims.
- The current tests do not verify a complete matrix of accepted/rejected source MIME types, spoofed file extensions, empty files, source-file size, post-resize size, base64 expansion, and final upload payload size.
- No synthetic test can establish the purpose or compatibility of the single Production object without inspecting its path or contents; those remain intentionally unread.

## Security and compatibility conclusions

1. The existing private bucket and 120-second signed-download behavior should be preserved.
2. The legacy Admin read-only fallback is still a consumer of legacy blob references even though the final control layer blocks the legacy KV sync/upload UI and remote KV writes.
3. A direct `v67_documents` join policy would not authorize legacy blob references unless an explicit mapping is created. Because current document metadata is empty, adding such a policy now could break legacy file display.
4. The old upload helper uses upsert and relies on the current INSERT/SELECT/UPDATE policy combination. Do not remove or narrow these permissions without testing the exact Storage API behavior.
5. The V100.90 frontend MIME/size validation proposal is not equivalent to server-side bucket restrictions. Do not enable a bucket MIME allowlist until legacy read compatibility and all remaining upload workflows are inventoried.
6. One aggregate object and zero metadata rows are not enough to infer that the object is orphaned or safe to delete. Do not inspect, move, overwrite, or delete it as part of this audit.
7. Payment proof needs a payment-bound normalized design if migrated; the existing document parent model does not justify attaching it to another entity.

## Next safe steps

1. Complete repository-wide inventory for remaining scripts, build tooling, and historical deployment artifacts. The five currently deployed Edge Functions have already been reviewed and contained no Storage API references.
2. Add synthetic entry-point tests for each of the four real document/image flows, including source-file and final-payload size boundaries. Keep backup restore/import separate.
3. Add a disposable Supabase integration test (not Production) for signed URL expiry and actual role/JWT denial, if an approved disposable environment becomes available. Do not create paid staging resources without renewed approval.
4. Keep legacy `b/<hash>` reads separate from normalized document metadata. Do not add a metadata join or alter bucket policy until the legacy object mapping and parent-scope authorization are proven.
5. Design payment-proof migration around a stable `payment_id` parent, idempotent reconciliation, immutable audit, and rollback; preserve original legacy proofs until each normalized copy is verified.
6. Only after the compatibility matrix passes should a separate implementation PR propose client validation and server-side bucket restrictions. Any Production bucket/policy change requires separate explicit approval and a rollback plan.

## Explicit non-actions

- No Storage object names, paths, or contents read.
- No member/application/claim/payment data read.
- No Storage object uploaded, overwritten, moved, or deleted.
- No bucket settings, RLS, grants, schema, Auth, secrets, or Edge Functions changed.
- No Supabase migration applied.
- No Vercel Preview or deployment created.
- No Production feature flag changed.
