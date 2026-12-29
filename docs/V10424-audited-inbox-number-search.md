# V104.24 — Audited Inbox Application Number Search

**Status:** branch/PR candidate. The audited Applications page now has an application-number prefix search control.

## Behavior

- Search is available from the audited inbox, not the legacy local archive.
- Only application-number prefixes are accepted: 3–40 characters; whitespace and wildcard characters are rejected.
- Search calls the V104.22 integration adapter, which uses the V104.21 caller-JWT browser client and V104.20 Edge candidate.
- Search results expose only application UUID for the audited detail request, application number, status, and submitted/created date.
- Selecting a result calls the existing audited review API; no applicant fields are added to the search result table.
- Enter and button submission are supported.
- Search errors fail closed; no local \`S.apps\`, \`applicant_data\`, name, ID-card, phone, or legacy KV fallback.
- The regular audited list and status filter remain available.

## Validation

Synthetic DOM tests cover search invocation, Enter key, invalid query rejection, minimal result fields, audited detail routing, fail-closed errors and caller-token integration wiring. Existing V104.21–V104.23 tests are run in the same workflow.

## Limitations and release gates

- The old \`aFilter()\` / legacy archive implementation remains in source for historical compatibility but is not rendered by the current \`V.applications\` route. It still requires a separate retirement/gating increment; do not re-enable it.
- Search and review APIs remain candidates and are not deployed to hosted Supabase. The new search control will fail closed until separately approved and deployed.
- No live Supabase connection, migration, Auth/RLS/Vault/secret change, real data access, main merge, Preview deployment or Production deployment.
