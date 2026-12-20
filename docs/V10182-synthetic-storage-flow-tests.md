# V101.82 — Synthetic legacy Storage flow tests

Status: isolated Node tests execute the current `sbUpload` and `sbDownload` function source extracted from `index.html`. All network calls, auth, signed-URL responses, and file bytes are synthetic mocks.

## Coverage

- Upload maps `b:<hash>` to the existing private `docs/b/<hash>` path.
- Upload retains POST + `x-upsert: true` and forwards the data-URL MIME type and decoded bytes.
- Upload rejects a simulated Storage 403 response.
- Download requests a signed URL with the existing 120-second expiry and fetches the returned URL.
- Download rejects missing signed URLs and denied object downloads.

## Limits

These tests exercise the current browser functions with mocked dependencies. They do not contact Supabase, prove Storage RLS behavior, validate actual JWT claims, exercise bucket configuration, or prove compatibility against the single Production object. No real file bytes or business records are used.

## Explicit non-actions

- No application behavior or MIME/size policy changed.
- No Storage object, bucket setting, policy, schema, Auth, secret, or Edge Function changed.
- No Production query or write was performed.
- No Vercel Preview or deployment was created.
