# V101.67 — Legacy Storage read-only compatibility and object inventory

Status: repository/source and aggregate metadata audit. No Storage object path or content was read. No runtime or Production configuration changed.

## Evidence collected (2026-12-20)

### Main branch source

- `SB.cfg.legacyKvDisabled` defaults to `true`; `sbSync()` returns before KV synchronization when this flag is true.
- The production-read path for an Admin can still call `loadLegacyKvReadOnly()` when normalized member/application data is empty.
- `loadLegacyKvReadOnly()` reads legacy KV rows excluding keys matching `b:*`, then calls `blobIn()` to resolve blob references.
- `blobIn()` calls `sbDownload()` for unresolved `@@b:<hash>` tokens. If Storage download fails, it attempts a fallback lookup from the legacy KV table.
- `sbDownload()` requests a signed URL with a 120-second expiry. It does not make the bucket public.
- The legacy upload function `sbUpload()` uses `x-upsert: true` and maps a token of the form `b:<hash>` to object name `b/<hash>`. The normal legacy KV write/sync path is currently disabled by the default flag; do not assume this old upload function is an active production writer.
- The source has a single shared Storage upload/download implementation in the reviewed `index.html`; no `storage.from()` or `createSignedUrl()` SDK call was found in that file. This is not proof that no other repository component or deployed Edge Function accesses Storage.

### Production aggregate metadata only

Read-only SQL returned:
- `storage.objects` rows for bucket `docs`: 1.
- `public.v67_documents` rows: 0.
- `v67_documents` rows with `storage_bucket='docs'`: 0.

No object names, object paths, object metadata, file contents, member rows, application rows, claims, payments, or other financial records were read. With zero document metadata rows, the single object cannot be mapped to a normalized document from current metadata. Its actual path and purpose remain unknown.

## Security and compatibility conclusions

1. The existing private bucket and 120-second signed-download behavior should be preserved.
2. The legacy Admin read-only fallback is still a consumer of legacy blob references even though the normal legacy KV sync/upload path is disabled by default.
3. A direct `v67_documents` join policy would not authorize legacy blob references unless an explicit mapping is created. Because current document metadata is empty, adding such a policy now could break legacy file display.
4. The old upload helper uses upsert and relies on the current INSERT/SELECT/UPDATE policy combination. Do not remove or narrow these permissions without testing the exact Storage API behavior.
5. The V100.90 frontend MIME/size validation proposal is not equivalent to server-side bucket restrictions. Do not enable a bucket MIME allowlist until legacy read compatibility and all remaining upload workflows are inventoried.
6. One aggregate object and zero metadata rows are not enough to infer that the object is orphaned or safe to delete. Do not inspect, move, overwrite, or delete it as part of this audit.

## Next safe steps

1. Inventory repository-wide Storage access outside `index.html`, including Edge Functions, scripts, and deployment configuration, without reading object paths or contents.
2. Identify every current and historical upload entry point, accepted MIME type, and maximum payload size from source/tests.
3. Establish a synthetic-file test plan for private upload, upsert, signed download, expiry, and denied roles.
4. Decide whether the legacy `b/<hash>` namespace remains read-only until legacy KV retirement, or receives an explicit metadata mapping. Do not combine it with normalized document paths by assumption.
5. Only after compatibility proof, prepare a separate implementation PR with bucket restrictions and parent-scope authorization. Any Production bucket/policy change requires a separate approval and rollback plan.

## Explicit non-actions

- No Storage object names, paths, or contents read.
- No member/application/claim/payment data read.
- No Storage object uploaded, overwritten, moved, or deleted.
- No bucket settings, RLS, grants, schema, Auth, secrets, or Edge Functions changed.
- No Supabase migration applied.
- No Vercel Preview or deployment created.
- No Production feature flag changed.
