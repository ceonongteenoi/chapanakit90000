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
- SQL validates the 13-digit Thai ID checksum, name, date of birth, unexpired ID card (when supplied), PDPA consent, read acknowledgement, and first beneficiary. It serializes same-person submissions and rejects same-fund duplicates while allowing a different fund.
- Application and all selected `v67_application_funds` links are inserted through the existing atomic RPC.
- The central four-tambon fund is eligible when active and marked `accepts_applications=true`; noncentral funds must belong to the selected tambon. Collection-only/inactive funds are rejected.
- Same request UUID and same canonical payload replays the original result. A different payload with the same request UUID is rejected.

## Important remaining work

1. Current wizard `saveApp()` still writes local state. It must be adapted to call this API only after a valid authenticated session.
2. Current wizard uses local member IDs for add-fund applications; these must be resolved to canonical UUIDs before that flow can be enabled.
3. Pair enrollment currently saves two separate local applications; it needs a separate atomic pair submission design before connecting that path.
5. Signature and attachment upload require the separate document API, durable upload intent/recovery, and authorization review. This endpoint deliberately rejects binary content and does not claim documents are saved.
5. Existing client-side fee fields are application declarations only. This endpoint does not create payments or receipts.
6. A full disposable Supabase Auth/PostgREST/Edge Function integration test is still required; current tests are source-contract plus PostgreSQL runtime tests.

## Production behavior safeguard

The current `saveApp()` path is device-local and cannot persist in Production, where local save is disabled. V103.69 adds an explicit Production guard so the wizard cannot display a false success for a draft or submitted application. Preview/local workflows remain unchanged.

## Explicit non-actions

- No Supabase migration applied to Production.
- No Edge Function deployed, Storage write, bucket/RLS/Auth/secret change.
- No Vercel Preview or Production deployment.
- No PR merge and no paid resources created.
