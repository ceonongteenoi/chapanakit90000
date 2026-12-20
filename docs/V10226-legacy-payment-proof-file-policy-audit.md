# V102.26 — Legacy payment-proof file policy and compatibility audit

## Status

Repository-only source audit on `audit/v10209-payment-proof-server-boundary`. No application code, SQL, RLS, Storage policy, bucket, Edge Function, Auth setting, secret, Production data, Preview, or deployment was changed.

## 1. Exact current source behavior

The current `index.html` payment-proof helper `proofRead(f)` implements these client-side rules:

- PDF is accepted when `f.type === 'application/pdf'`; files larger than `900,000` bytes are rejected with the existing 900 KB message.
- Images are accepted when the browser-reported MIME begins with `image/`.
- Images are converted to a data URL and resized first to a 1,100-pixel target at quality 0.7. If the resulting data URL exceeds 450,000 characters, the source image is resized again to an 800-pixel target at quality 0.6.
- The helper returns the original filename, a coarse `pdf` / `img` type, and the data URL.
- The same helper is used for proof attached during payment creation and for late attachment.
- The initial payment form picker and late-attachment picker both advertise `image/*,application/pdf`.

These are browser-side compatibility behaviors only. The MIME value and filename are client-controlled; the image thresholds are data-URL character counts rather than a guaranteed final stored-byte cap. This audit does not establish a server-side file-size or signature-validation boundary.

## 2. Existing lifecycle and permission behavior

- Initial payment creation can attach one proof to each newly created payment record produced by that form submission.
- Late attachment is allowed only when the payment has no existing proof and the caller passes the legacy UI `fin.receive` permission check.
- The late-attachment handler rejects when `p.proof` already exists. It does not provide a replace operation.
- Viewing proof is separately gated by `payment_proof.read` in the frontend.
- These are legacy client-side controls over the application's payment state. They are not a trusted server authorization boundary and do not prove that the underlying stored bytes are protected against direct access.

## 3. Compatibility implications for normalized proof work

1. Preserve the current 900 KB PDF behavior as a compatibility reference until a business owner explicitly changes it.
2. Do not interpret the image data-URL thresholds as a server-side byte-size policy.
3. Do not trust browser MIME or extension; a future server endpoint must inspect actual bytes and enforce a separately approved byte limit.
4. Do not silently broaden Collector permissions or infer upload/replace permission from `fin.receive`.
5. Keep the legacy one-time-attachment behavior unchanged while normalized proof authorization and migration are designed.
6. The normalized flow must retain the previously confirmed rule: at most one active proof per payment; a successful replacement creates a new version and retains the superseded version.

## 4. Decisions still required

Before implementing a normalized upload endpoint, the business owner must confirm:

- Accepted formats: retain JPEG/PNG/WebP/PDF candidate set, or define another explicit list.
- Maximum original and stored byte sizes for PDFs and images. The existing 900 KB PDF rule is a legacy UI cap, not automatic approval of the new server cap.
- Collector policy: no upload, first attachment only, or first attachment plus replacement.
- Whether every replacement requires a non-empty reason.
- Member and oversight-role proof visibility.
- Retention and access behavior after void/refund.

Until confirmed, normalized Collector upload/replace, member proof viewing, and non-Admin proof access remain denied by default.

## 5. Test requirements for the implementation phase

Use synthetic files and identities in a disposable environment:

- PDF exactly at and just above the selected byte cap.
- Valid JPEG/PNG/WebP and malformed or spoofed MIME/extension samples.
- Empty, truncated, and oversized files.
- Verify server-computed size, signature, and SHA-256 against stored bytes.
- Verify that image re-encoding (if selected) measures the final stored bytes, not a data URL string length.
- Verify initial attach, denied duplicate attach, replacement with retained prior version, and concurrent replacement serialization.
- Verify denied cross-scope upload/read and direct Storage access.
- Verify that an authorization or audit failure never makes a pending object readable.

## Release gate

This document is an audit only. No runtime behavior or Production resource was changed. Normalized payment-proof implementation remains NO-GO until the outstanding business decisions are confirmed and disposable Supabase integration tests pass. No Merge, Preview, or Deploy is requested.
