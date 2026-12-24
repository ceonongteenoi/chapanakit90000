# V103.69 — Authenticated application submission API

Status: repository-only candidate. The migration and Edge Function are not deployed and the current browser wizard is not wired to this endpoint. Production wizard save/submit is explicitly blocked from reporting a local-only save as successful until this integration is completed.

## Request contract

POST to the Supabase Edge Function `application-submit` with the caller's Supabase Auth bearer token and JSON:

- `request_id`: UUID generated once per submit attempt and reused for retries.
- `tambon_name`: exact canonical Thai name from `v67_tambons.name`.
- `fund_keys`: exact legacy IDs such as `F1`, `F2`, `F3`; mapping occurs server-side through `v67_funds.legacy_id`.
- `applicant_data`: application form JSON. Client-provided `funds` is removed; binary card images, documents, and signatures are rejected.
- `applicant_member_id`: optional canonical UUID; local device IDs such as `M001` are not accepted.

The API does not accept a client-generated application number. The database generates a unique Buddhist-year number using a private sequence and returns it with the application UUID.

## Authorization and transaction boundary

- Validates the bearer token with Supabase Auth.
- Uses the caller's anon-key client and forwards the same JWT to Postgres; no service-role key is used by this function.
- SQL rechecks active profile, Admin/Registrar role, `applications.create`, Registrar's own tambon, exact canonical tambon, exact unique legacy fund keys, and fund eligibility.
- SQL validates the 13-digit Thai ID checksum, name, date of birth, unexpired ID card (when supplied), PDPA consent, read acknowledgement, and first beneficiary. It serializes same-person submissions and rejects a repeated active application for the same fund while allowing a different fund. It also hashes the normalized ID using the existing `v67_members.id_card_hash` SHA-256 contract and checks active `v67_member_funds` links, so an existing member cannot reapply to the same fund even when the browser has only a local member ID.
- Application and all selected `v67_application_funds` links are inserted through the existing atomic RPC.
- The central four-tambon fund is eligible when active and marked `accepts_applications=true`; noncentral funds must belong to the selected tambon. Collection-only/inactive funds are rejected.
- Same request UUID and same canonical payload replays the original result. A different payload with the same request UUID is rejected.

## Important remaining work

1. Current wizard `saveApp()` still writes local state; it must be adapted to call this API only after a valid authenticated session. Production now blocks local-only save success until this is wired.
2. This candidate currently stores the validated 13-digit ID in `v67_applications.applicant_data` JSON. Before Production, move it to the same encrypted/hash/last-four model as member ID cards and expose it only through an audited, authorization-checked reveal path.
3. Current Production login deliberately allows Admin only; Registrar login must remain gated until its read/RLS role matrix is verified.
4. Add-fund applications still use local member IDs and need canonical member UUID resolution.
5. Pair enrollment currently saves two separate local applications and needs an atomic pair submission design before connecting that path.
6. Signature and attachment upload require the separate document API, durable upload intent/recovery, and authorization review.
7. Client-side fee fields are application declarations only. This endpoint does not create payments or receipts.
8. Age/bylaw eligibility settings are still local application settings and need a canonical server-side configuration before the API can enforce age-window rules.
9. A full disposable Supabase Auth/PostgREST/Edge Function integration test is still required; current tests are source-contract plus PostgreSQL runtime tests.

## Production behavior safeguard

The current `saveApp()` path is device-local and cannot persist in Production, where local save is disabled. V103.69 adds an explicit Production guard so the wizard cannot display a false success for a draft or submitted application. Preview/local workflows remain unchanged.

## Explicit non-actions

- No Supabase migration applied to Production.
- No Edge Function deployed, Storage write, bucket/RLS/Auth/secret change.
- No Vercel Preview or Production deployment.
- No PR merge and no paid resources created.
