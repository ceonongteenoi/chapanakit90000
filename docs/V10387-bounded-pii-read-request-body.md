# V103.87 — Bounded applicant PII read request body

Status: isolated hardening patch against the V103.86 candidate. No deployment, secrets, live database, or Production changes.

## Changes
- Enforce `application/json` content type before parsing.
- Reject declared Content-Length above 4 KiB immediately.
- Read request bodies as a stream and stop/cancel as soon as the 4 KiB limit is crossed; do not buffer an arbitrarily large body with `req.text()`.
- Decode UTF-8 in fatal mode and reject malformed encodings.
- Preserve the existing strict JSON field allowlist and caller-JWT authorization path.

## Tests
- Oversized body is rejected before Supabase client construction.
- Wrong content type is rejected before Supabase client construction.
- Malformed UTF-8 is rejected before Supabase client construction.
- Existing caller-JWT, Origin, no-store, RPC-denial and keyring tests remain in the same test suite.

This is request-boundary hardening only. V103.86 remains a candidate; the RPC schema is still a disposable fixture and the existing browser reads/writes still require remediation before live use.
