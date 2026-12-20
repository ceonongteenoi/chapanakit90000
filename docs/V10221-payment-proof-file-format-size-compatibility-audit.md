# V102.21 — Payment-proof file format and size compatibility audit

Status: source-derived compatibility audit plus user-confirmed format decision. The approved allowlist is recorded below; no size limit, client code, server endpoint, Storage bucket/policy, schema, Production data, Preview, or deployment is changed.

## 1. Sources reviewed

- `index.html` on the current mainline source, through the existing source-contract tests.
- `tests/v10206-upload-entrypoint-boundaries.test.mjs`.
- `docs/V10167-storage-file-flow-compatibility-inventory.md`.
- `docs/V10194-payment-proof-operation-boundary-audit.md`.

This review does not inspect Production proof objects or their contents. It does not establish which formats members have actually uploaded.

## 2. Verified legacy payment-proof behavior

The current payment-proof picker advertises `image/*,application/pdf` for both initial payment creation and late attachment.

The existing `proofRead(f)` behavior is pinned by source-contract tests:

- PDF is accepted only when browser-reported `f.type` is exactly `application/pdf`.
- The PDF source-file limit is `900,000` bytes (the existing code compares `f.size > 9e5`).
- Image input is accepted by a broad browser-reported `image/*` MIME-prefix check.
- The image path reads the image and applies resizing; the source-contract test pins the existing `shrink(d,1100,.7)` path.
- If the resulting data URL string exceeds `450,000` characters, the code applies a second resize path `shrink(d,800,.6)`.
- The current image path does not establish a fixed original-file byte limit. The encoded data URL character threshold is not a byte-size limit and is not equivalent to the final stored object size.
- These are client-side compatibility behaviors, not server-side byte validation. Browser MIME values and file extensions are not trustworthy evidence of actual file format.

## 3. Important distinctions

| Concern | Verified legacy behavior | What remains unproven |
|---|---|---|
| PDF type | Browser-reported `application/pdf` | Actual PDF signature/structure is not verified by the client check |
| PDF size | Source file limited to 900,000 bytes | No approved server-side maximum for normalized proofs |
| Images | Broad `image/*` input and client resize | Exact real-world formats in use; actual-byte signature; fixed original byte cap |
| Resized image | Resize attempts at 1100/.7, then 800/.6 when data URL exceeds 450,000 chars | Final byte size, deterministic output MIME, and server-stored byte cap |
| Upload boundary | Legacy KV/data-URL flow, with large blobs externalized by existing storage logic | This does not establish a secure normalized proof upload boundary |

Do not reinterpret the 450,000-character data URL threshold as 450 KB, 450,000 bytes, or an approved upload cap. Base64 and data-URL overhead make those values different.

## 4. Compatibility recommendation for the new normalized proof flow

**User-confirmed format decision — option A:** the normalized payment-proof flow is to accept JPEG, PNG, WebP, and PDF only. HEIC/HEIF, GIF, TIFF, and other unsupported formats are rejected with a clear Thai-language explanation; do not silently accept or convert them server-side. This is a forward-looking policy for the normalized flow and does not rewrite legacy records or claim that all existing legacy files use these formats.

The normalized endpoint must inspect actual bytes, verify file signatures and MIME consistency, reject empty/malformed content, calculate SHA-256 over the accepted bytes, and enforce separate limits for:
1. original bytes received from the browser;
2. normalized/transcoded bytes, if image re-encoding is used; and
3. final object bytes stored in the private bucket.

Client-side resize is a usability/compatibility step only. It cannot replace server-side validation.

## 5. Decisions still required

1. What maximum source-file size should apply to images?
2. Should the existing 900,000-byte PDF source cap be retained, increased, or replaced?
3. What maximum final stored-object size should apply after image processing?

The accepted formats and unsupported-format behavior are resolved by the user's selection of option A. Do not infer any size limit from the legacy 900,000-byte PDF cap or 450,000-character data-URL threshold.

These decisions are separate from the already confirmed versioning rule: one active proof per payment, with superseded versions retained.

## 6. Release boundary

This audit does not authorize a schema migration, Edge Function, Storage policy/bucket change, Auth change, secret, legacy object migration, Production data access, Preview, or deployment. Production rollout remains NO-GO pending the remaining business decisions and disposable-environment integration tests.
