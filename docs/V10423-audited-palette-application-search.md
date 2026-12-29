# V104.23 — Audited Application Number Search in Command Palette

**Status:** isolated UI migration candidate; branch/PR only.

## Changed behavior

- Command palette application search is restored for **application-number prefixes only**.
- Query starts at 3 characters, is capped at 40 characters, and rejects wildcard/whitespace characters before making a request.
- Input is debounced by 220 ms; stale responses are ignored.
- Search uses the V104.22 integration adapter, which calls the V104.21 caller-JWT client and V104.20 Edge candidate.
- Results show application number and canonical status only; no applicant name, national ID, phone, address or beneficiary fields.
- Selecting a result sets the internal application UUID as the initial detail target and opens the audited Applications page.
- On access denial, missing service or network failure, the palette displays a generic unavailable result and never falls back to local \`S.apps\`.

## Validation

The V104.23 workflow checks the palette's audited adapter path, caller session callback, query bounds/debounce/stale response guard, minimal result fields, safe navigation, no local PII search and inline-script syntax. It also runs the V104.20–V104.22 synthetic suites.

## Release gates

V104.19 SQL and V104.20 Edge are not deployed to Supabase. The search result action depends on the audited Applications page and current endpoint deployment. No hosted Auth/PostgREST integration, real data, migration, secret changes, main merge or Preview/Production deployment.
