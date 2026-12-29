# V104.21 — Application Number Search Browser Client

**Status:** isolated browser client candidate; not imported into the application entrypoint.

- Calls V104.20 \`application-number-search-v10420\`.
- Gets the current caller access token through an injected callback on every search.
- Uses only a public anon/publishable key; never accesses localStorage/sessionStorage or persists credentials.
- Uses \`credentials: omit\`, \`cache: no-store\` and \`redirect: error\`.
- Validates UUID, application-number prefix syntax and limit 1–20.
- Enforces a 64 KiB response cap and exact minimal result allowlist.
- Rejects applicant-level fields, duplicate IDs, invalid status/timestamps and malformed result counts.
- Returns immutable result models and normalizes network/HTTP failures.

## Validation

Synthetic Node tests use mocked fetch and cover caller JWT, request validation, public-key restrictions, PII rejection, duplicate rows, size limits and failure normalization.

## Not integrated

No command-palette UI, hosted Supabase integration, Edge deployment, migration, Auth/RLS/Vault/secret change, merge to \`main\`, or Preview/Production deployment. The SQL and Edge dependencies remain candidates.
