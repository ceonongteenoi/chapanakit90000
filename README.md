# v70 Neon Preview Server Integration

This is a **preview-only backend foundation**, not a production release and not yet wired into the existing monolithic `index.html` UI.

## What it does

- Vercel Node function at `GET/POST /api/v70-dev`.
- Validates the Supabase access token by calling Supabase Auth `/auth/v1/user`.
- Looks up the authenticated user's active `v67_profiles` row in Neon.
- Allows active profiles to read safe development counts.
- Allows `admin`, `executive`, and `treasurer` roles to create a draft journal entry in Neon Development only.
- Inserts the journal entry and metadata-only audit event in one Neon transaction.
- Does not return SQL details, tokens, or connection strings.
- The browser helper receives the existing Supabase client; it never sees Neon credentials.

## Environment variables (Preview only)

- `V70_NEON_ENV=development`
- `NEON_DATABASE_URL` (sensitive; server-only)
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`

The handler refuses to run if `VERCEL_ENV=production`, if the marker is not `development`, or if the database host is not a Neon host. Do not add these variables to Production.

## Database role

The `v70_api` role is deliberately narrow:

- `SELECT` on `v67_profiles` only.
- `SELECT`, `INSERT`, `UPDATE` on `v70_journal_entries`.
- `INSERT` on `v70_audit_events`.
- No access to member, payment, applicant, bank-account, or national-ID tables.
- RLS is enabled on the v70 journal and audit tables with policies scoped to `v70_api`.

## Install and test

```bash
npm install
npm test
npm run check
```

## Frontend wiring (not yet performed)

Load `public/js/v70-dev-client.js` after the existing Supabase client is initialized. Call `V70DevApi.status(existingSupabaseClient)` from a development-only diagnostics panel. Do not expose `NEON_DATABASE_URL` in HTML or any `NEXT_PUBLIC_*` variable.

The helper is provided but is intentionally not injected into the current production HTML. Full UI CRUD wiring, role-by-tambon checks, migration parity, and staging acceptance tests remain outstanding.
