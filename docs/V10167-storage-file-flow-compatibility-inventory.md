# V101.67 — Legacy Storage file-flow and MIME compatibility inventory

Status: source-only inventory and release gate. No application code, Storage policy, bucket setting, or Production data is changed by this document.

## Scope and method

Reviewed the current `main/index.html` source and the open V100.90 PR #89 patch. This is static source inspection only. No Storage object names, object contents, member records, payment records, or application records were read.

## Current upload/download architecture

The current application does not use `v67_documents` as the index for its existing file flow.

1. `tok(v)` detects data URLs larger than 20,000 characters and stores the data URL in the in-memory `BLK` map under a `b:<hash>` token. Serialized KV data stores an `@@b:<hash>` reference.
2. `sbPush()` selects newly referenced blobs from `BLN`, calls `sbUpload()` for each, then writes the serialized state to `public.kv`.
3. `sbUpload()` derives the object name by replacing the token colon with a slash, resulting in `b/<hash>`; it sends `POST /storage/v1/object/docs/<path>` with `x-upsert: true`.
4. `blobIn()` resolves `@@b:<hash>` references by calling `sbDownload()`. If Storage download fails, it falls back to a KV lookup for the token key.
5. `sbDownload()` requests a signed URL with `expiresIn: 120` seconds and fetches the private object.

The blob hash is content-derived and is not a member, application, claim, or document UUID. A metadata-based Storage policy cannot safely assume that `b/<hash>` corresponds to `v67_documents.storage_path`.

## Upload entry points found in main/index.html

| Flow | Input and current handling | Storage consequence |
|---|---|---|
| Member intake card image | `wizFile`; file picker accepts `image/*`; image is read and resized before entering wizard state | Large data URL may be externalized by `tok()` into `docs/b/<hash>` |
| Application attachments | `wizDocFile`; picker accepts `image/*,application/pdf`; images are resized; PDFs retain their data URL | Large attachment may be externalized into the same legacy blob namespace |
| Payment proof at payment creation | `pProof`; picker accepts `image/*,application/pdf`; PDF cap is 900 KB; images are resized | Proof is stored in legacy KV state; large data URL may be externalized |
| Late payment-proof attachment | `pfLate`; same broad picker and `proofRead()` validation | Same legacy KV/Storage path |
| Backup restore/import | JSON/CSV/TXT/XLSX/XLS file input | Not a direct Storage upload entry point; must not be confused with the private `docs` bucket |

There are seven file-input occurrences in the reviewed source, but only the four flows above handle application document/image content. Backup restore/import is a separate local data-import path.

## Current client-side MIME/size behavior

- Intake card input accepts any browser-reported `image/*`; no explicit source-file size check is visible in the intake handler before `fileURL()` and `shrink()`.
- Application attachment input accepts any `image/*` plus PDF. Images are resized; PDFs are retained as data URLs. The handler limits the number of attachments to five, but no explicit byte-size cap is visible there.
- Payment proof accepts PDF up to 900 KB; images are accepted by the broad `image/*` check and resized. The picker also advertises `image/*`.
- The shared `sbUpload()` in main does not currently enforce a MIME allowlist, non-empty body, or maximum byte count.
- The open V100.90 PR #89 proposes JPEG/PNG/WebP/PDF and a 10 MiB shared-upload cap, but its branch is based on an older preview branch. It has not been merged into current main as of this inventory.

## Compatibility risks in V100.90 proposal

The proposed MIME allowlist is narrower than the current intake and attachment pickers. It may reject legitimate HEIC/HEIF, GIF, TIFF, or other browser-supported image formats currently admitted by `image/*`. This is a compatibility risk, not evidence that such files are currently present in Production.

A 10 MiB shared upload limit is not equivalent to a 10 MiB original-file limit: the shared uploader receives the data URL payload after application processing, and base64 encoding increases payload size. PDF attachments are not resized by the image path. Tests must cover both original file size and encoded/storage payload size.

Changing the shared `sbUpload()` guard alone does not provide a clear user-facing explanation at each intake/attachment/proof flow. Entry-point validation should produce actionable Thai-language errors while the server-side bucket restrictions remain the enforcement boundary.

## Recommended implementation sequence

1. Keep legacy KV blobs in the existing `docs/b/<hash>` namespace during compatibility work; do not change object names or bulk-migrate objects.
2. Inventory actual browser/device MIME types used by each upload flow through synthetic test files and stakeholder-confirmed accepted formats. Do not infer actual Production usage from browser picker declarations.
3. Choose a documented allowlist and maximum size separately for:
   - member card image;
   - application attachments;
   - payment proof images;
   - payment proof PDFs.
4. Define limits in terms of original file bytes and final uploaded bytes, accounting for image resizing and base64 expansion.
5. Apply matching client checks at each entry point and a shared final-payload check in `sbUpload()`. Keep server-side bucket limits aligned only after compatibility testing.
6. Test valid/invalid MIME, spoofed extension, empty file, over-limit source file, over-limit final payload, PDF boundary, image resize failure, upload retry/upsert, signed download, and KV fallback using synthetic fixtures.
7. Keep normalized `v67_documents` attachments as a separately designed flow with an explicit metadata reservation and parent-scope authorization contract. Do not retrofit the legacy hash path into document metadata by assumption.
8. Only after a complete non-production compatibility matrix passes should a separate migration/policy PR be proposed.

## Release gates and explicit non-actions

- No V100.90 code was cherry-picked or merged.
- No MIME allowlist or size restriction was applied to Production.
- No Storage policy, bucket setting, object, schema, Auth, secret, Edge Function, or feature flag was changed.
- No member, application, claim, payment, or financial rows were queried.
- No Vercel Preview or deployment was created.
- No production Storage paths or file contents were inspected.
