# V104.06 — Audited application inbox UI

**Status:** browser UI wired to the V104.05 audited list/review integration adapter. Read-only; no write, print, export, or legacy KV fallback in this route.

## UI behavior

- Replaces the default Applications page with a dedicated audited inbox.
- Loads list rows only through the V103.99 caller-JWT list client and details only through the V104.02 caller-JWT review client.
- Obtains the current access token from the live in-memory Supabase session after `sbAuth()` refresh; it does not read browser storage itself.
- Supports status filtering, bounded pagination, and a detail view with only the audited DTO fields.
- Uses DOM `textContent` rather than interpolating API values into HTML.
- No automatic empty-data substitution or fallback to legacy KV when API calls fail.
- Existing `appView` entry points route to the audited page using the normalized remote application UUID when available.

## Important remaining limitations

- The legacy `V67Adapter.load()` still selects `v67_applications.applicant_data` to support other existing application-dependent workflows. This PR does not claim that the broad raw PII read has been removed from the overall browser runtime.
- The legacy KV fallback function remains in source and the current Production bootstrap still invokes the old loader. The new Applications route itself never calls that fallback.
- The audited RPC and Edge Functions are not deployed to Supabase. In an environment without those endpoints, this page will show an explicit unavailable/denied state and will not fall back to local or KV application data.
- Other dashboard, search, portal, print/export, member conversion, edit, approval, and historical views still require separate migration/gating before the raw applicant_data projection can be removed.
- Review DTO includes DOB, phone, address and beneficiary details; existing role/purpose policy and data minimization need further review.
- No real Supabase Auth/PostgREST/Edge integration has been run.

## Safety

No Supabase schema, RLS, Auth, Vault, secrets, Edge Function deployment, real user data, Preview/Production deployment, merge, or business-record mutation.
