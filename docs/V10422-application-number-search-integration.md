# V104.22 — Application Number Search Integration Adapter

**Status:** isolated UI-facing adapter candidate; not wired into the command palette.

- Composes the V104.21 caller-JWT browser search client.
- Generates a fresh UUID audit request ID for every search.
- Validates query syntax and result limit before invoking the client.
- Revalidates result count and exact fields, rejects duplicate application IDs and returns immutable view models.
- No cache, browser storage, applicant PII, legacy fallback or write methods.

## Validation

Synthetic Node tests cover request mapping, request-ID uniqueness, invalid input, immutable result mapping, malformed DTO rejection, factory configuration and absence of storage/fallback/write paths. The V104.21 browser-client suite also runs.

## Not integrated

The command palette still does not search applications. This adapter is not imported into \`index.html\`. No hosted Supabase integration, Edge deployment, migration, Auth/RLS/Vault/secret change, real data access, main merge or Preview/Production deployment.
