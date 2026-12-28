# V104.02 — Browser client for audited application review

**Status:** isolated browser client candidate. Not wired into `index.html` and not active in Production.

## Purpose

Provide a browser-side client for the V104.01 caller-JWT Edge Function, which in turn calls the V104.00 audited review RPC. The application detail UI must not call the database RPC directly or consume raw `applicant_data`.

## Contract

- Requires a root Supabase HTTPS URL (localhost HTTP only for local testing), a public anon/publishable key, and an injected access-token callback.
- Rejects `sb_secret_` keys and legacy JWT keys whose role is not `anon`.
- Reads the current access token on every request; does not read/write localStorage or sessionStorage.
- Sends only `application_id` and `request_id` to `POST /functions/v1/application-review-v10401`.
- Uses `credentials: omit`, `cache: no-store`, and `redirect: error`.
- Bounds streamed response parsing to 128 KiB.
- Strictly validates the application, applicant, funds and beneficiary allowlists; rejects full IDs, raw applicant JSON, health, documents, signatures, OCR, beneficiary contact details and unexpected fields.
- Normalizes network/HTTP errors without exposing server response bodies.

## Tests

Synthetic Node tests cover caller-token freshness, endpoint and request shape, public key forwarding, no credential persistence, request validation, error normalization, sensitive-field rejection, nested bounds, date/timestamp validation, streamed response size and key/URL configuration. CI run [#52318838803](https://github.com/ceonongteenoi/chapanakit90000/actions/runs/52318838803) passed.

## Deliberate non-activation

The client is not imported into `index.html`. The current detail drawer expects fields not included in the safe V104.00 DTO (health declarations, card/document blobs, signatures, full IDs and beneficiary contacts). It would be unsafe to silently substitute this smaller DTO into the old drawer. A separate UI migration must show only the reviewed fields and make unavailable fields explicit.

## Release gates

- V104.00 is validated in disposable PostgreSQL only; no real Supabase integration test yet.
- V104.01 Edge Function is not deployed.
- V103.69 plaintext ID-at-rest and legacy broad browser read paths remain blockers.
- Full-ID reveal, health, document/signature viewing, print/export remain separate audited workflows.
- No Supabase, Preview, Production, merge or deployment changes.
