# V71 Neon Preview Backend — First Integration Slice

**Date:** 2026-12-04  
**Status:** Preview implementation deployed; runtime identity test still requires an authenticated user session in the Vercel Preview.

## What was added

- `api/v71/health.js`: Preview-only Neon connectivity check.
- `api/v71/session.js`: validates a Supabase access token against Supabase Auth, then checks the user's development allowlist and scopes in Neon.
- `lib/v71-backend.js`: shared fail-closed environment guard, bearer parser, auth verification, Neon client, and response security headers.
- `index.html`: the admin database diagnostics page now has a button to test the Neon Preview backend and show the validated role/tambon/fund scope counts.
- `package.json`: adds `@neondatabase/serverless` for HTTP-compatible Neon connections.
- `test/v71-backend.test.js`: unit coverage for the Preview guard, bearer parsing, and supported role allowlist.

## Environment and access boundary

The Vercel project already has Preview-only configuration for `V70_NEON_ENV=development`, `NEON_DATABASE_URL`, `SUPABASE_URL`, and `SUPABASE_ANON_KEY`. No Production environment variable was changed or added.

The backend refuses requests unless both conditions hold:

- `VERCEL_ENV === "preview"`
- `V70_NEON_ENV === "development"`

The Neon connection is expected to use the restricted `v70_api` database role. Read-only inspection on the Neon development branch confirmed this role is not superuser and does not have BYPASSRLS, and it has SELECT access to the development access/scope allowlists. It cannot read the normalized member table directly. The API returns only the authenticated user's role and assigned tambon/fund scope IDs after server-side token verification.

The current development allowlist has one active test profile (role: treasurer) and one tambon scope. This is a development fixture, not the complete staff/4-tambon authorization matrix.

## Endpoints

### `GET /api/v71/health`

- Preview-only.
- Executes `SELECT 1` through Neon.
- Returns a minimal health result without database host, credentials, SQL text, or connection details.
- Does not require a user session.

### `GET /api/v71/session`

- Preview-only.
- Requires `Authorization: Bearer <Supabase access token>`.
- Validates the token with Supabase Auth `/auth/v1/user`; never trusts browser-supplied user ID, role, or tambon.
- Looks up `v70_dev_access`, `v70_dev_user_tambon_scopes`, and `v70_dev_user_fund_scopes` through the restricted Neon connection.
- Rejects inactive or unlisted users.
- Read-only; it does not write business data.

## Verification

- Vercel Preview deployment for commit `c769491ea4ab7b8b21424ab47303c7d18ccb334b` reached READY.
- Build logs show dependencies installed and deployment completed.
- The Preview URL is protected by Vercel SSO. The web fetch test could not access the endpoint without an authenticated Vercel session; therefore do not claim an end-to-end HTTP test has passed.
- GitHub Actions run #2 completed successfully: dependency install, unit tests, and syntax checks for all three backend JavaScript files passed.
- Vercel Preview deployment for the latest PR commit is READY at `https://chapanakit90000-git-v71-current-schema-audit-chapanakij90000.vercel.app`.
- No Neon business data was changed. No Supabase Production data, schema, Auth configuration, Edge Function, or Vercel Production deployment was changed.

## Not yet implemented

This slice deliberately does not enable normalized CRUD, payments, receipt posting, journal writes, audit writes, or data migration. The current app still uses local/legacy state for its business screens. Before enabling any write path, implement and test:

1. A reviewed identity/profile mapping for all production roles and four tambons.
2. A single-transaction idempotent write contract for business row + audit + ledger completion.
3. Table-by-table read projections and explicit authorization checks.
4. Backup/restore rehearsal and deterministic row-count/checksum reconciliation.
5. Full integration tests for inactive accounts, permission overrides, cross-tambon denials, duplicate requests, concurrent writes, and rollback.

**Release state:** Preview backend foundation only. Production untouched. No write endpoint is enabled.
