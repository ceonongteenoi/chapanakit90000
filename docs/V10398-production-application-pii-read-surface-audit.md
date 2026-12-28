# V103.98 — Production application PII read-surface audit

**Status:** read-only audit; no application code, schema, or live environment changed. This is a release-gate inventory, not an approval to expose additional PII.

## Executive finding

V103.96 and V103.97 provide a server-audited, minimized application-list RPC and a caller-JWT Edge handler candidate, but neither is wired into the current `index.html` data-loading path. The Production UI still uses a broad V67 read adapter that explicitly selects `v67_applications.applicant_data` and places that raw JSON in browser memory. A legacy KV fallback also loads the full `apps` array for Admin. The current code comments already identify this as a broad browser PII read, not an approved PII boundary.

Production currently blocks staff login for roles other than Admin and runs in read-only mode. That reduces exposure to other roles but does not make the Admin browser read, detail view, reveal, or print path server-audited.

## Confirmed read surfaces

### 1. Normalized V67 read adapter — critical

File: `index.html`

- `V67Adapter.load()` uses explicit table projections, but the `v67_applications` projection includes the entire `applicant_data` JSON column (around lines 4600–4625).
- The code comment immediately above the projection says this is a known broad browser PII read and not an approved PII access boundary.
- The mapper copies `a.applicant_data || {}` directly into each client application object as `data` (around line 4673). That object can contain the applicant's full national ID, date of birth, phone, address, health declarations, beneficiary details and other form fields.
- The same load also retrieves member phone/address/notes and claim-beneficiary contact fields in bulk. These are additional personal-data surfaces, even though the current Production login gate is Admin-only.
- The adapter is read-only at the database layer, but read-only does not mean data-minimized: the full values are still transferred to and held in the browser.

### 2. Legacy KV fallback — critical

- `loadProductionReadState()` falls back to `loadLegacyKvReadOnly(profile)` when normalized member/application tables have no business rows (around lines 4689–4719).
- `loadLegacyKvReadOnly()` allows Admin only, reads the legacy KV `apps` record, and assigns the complete value into the client state. It validates top-level keys and array bounds but does not minimize individual application fields.
- This fallback therefore bypasses the V103.96 list DTO and can reintroduce full applicant/beneficiary PII into browser memory.

### 3. Application detail drawer, reveal, and print — high

- `appDrawer()` renders applicant ID (masked by default), name, DOB/age, phone, address, funds, fee information, PDPA state, notes and beneficiary details from the in-memory `applicant_data` object (around lines 2932–2950).
- `A.appReveal()` displays the full applicant ID after appending an event to client-side `S.audit` (around line 3415). It then calls `save()`.
- `A.appPrint()` generates a printable application containing the full applicant ID, contact/address, health declaration, and beneficiary ID/phone (around lines 3458 onward).
- In Production, `save()` returns `false` without writing local state (around line 1936). Therefore the client-side audit append performed by reveal/print is not a durable server-side audit event. A UI toast or in-memory audit row is not sufficient evidence of audited PII access.
- These paths must not be treated as covered by the V103.83/V103.84 encrypted-PII fixture or V103.96 list audit. They are separate legacy frontend read paths.

### 4. Exports and backups — conditional / latent

- `appsExport()` and `apBulkExport()` export masked ID values but include applicant names, tambon, application status, dates and decision details (around lines 3438–3444). Their audit append is client-side and `save()` is disabled in Production.
- `backupExport()` serializes the entire in-memory state, but its `need('backup.manage')` guard currently blocks actions in Production. Preserve that block until a server-side, audited, encrypted backup workflow exists.
- `v84Backup()` serializes the entire in-memory state without its own permission check (around lines 3448–3455). Its current entry point is under the V86 center, whose navigation permission is `report.export`; that permission is suppressed by the Production read-only guard. Treat this as a latent unsafe handler and add an explicit server-side authorization gate or remove the action before changing Production navigation/permissions.

## Existing safeguards that remain in place

- Production boot returns an empty state rather than loading browser-local application/member snapshots (around lines 1894–1933).
- `save()` is disabled in Production.
- `need()` blocks Production writes, including the regular full-state `backupExport()` action.
- `saveApp()` explicitly refuses to submit applications on Production until the central API and document flow are complete (around line 3339).
- Production staff login currently rejects non-Admin roles pending role-specific RLS/read-scope verification (around lines 4990–5025).
- These controls are useful but do not replace minimizing server responses and auditing PII reads.

## V103.96 / V103.97 integration gap

- V103.96 list RPC returns a minimized DTO and writes allow/deny audit events in PostgreSQL.
- V103.97 Edge handler uses caller JWT + public anon/publishable key, validates the session and response, and has no Service Role path.
- Neither is currently called by `V67Adapter.load()` or the application list/detail UI. The old direct PostgREST projection and legacy KV fallback remain active.
- The Edge handler's mocked Node tests and disposable PostgreSQL migration tests do not prove real Supabase Auth/PostgREST/Edge integration.

## Required remediation sequence before enabling broader Production access

1. **Replace broad list loading:** wire the frontend list view to the V103.97 endpoint and remove `applicant_data` from the direct `v67_applications` projection. Keep only list DTO fields needed for display/filtering. Do not return full IDs, health, beneficiary contacts or arbitrary JSON in the list.
2. **Remove or quarantine the legacy KV fallback:** migrate the required data through an approved server process, then disable the full-array fallback. Do not expose raw `apps` JSON through a generic KV read.
3. **Build a separate audited review DTO:** fetch only fields needed for an authorized application detail view; check active profile, role, permission override and current tambon scope on every request/replay. Use the canonical application policy, not a client-side role check.
4. **Separate full-ID reveal:** full applicant/beneficiary ID must be retrieved only through a server-side audited reveal path with a recorded purpose and fresh authorization. Until the encrypted-at-rest path is integrated and independently reviewed, keep full-ID reveal disabled in Production.
5. **Gate print/export:** print, bulk export and CSV export must call a server-side audit endpoint before returning PII-bearing output. Keep print disabled or masked until this exists. Preserve Production backup restrictions; replace latent unguarded backup handlers with explicit checks.
6. **Minimize other bulk reads:** review member phone/address/notes, beneficiary contacts, claims and audit projections by role/purpose; add per-role/tambon server-side DTOs rather than loading every table into one browser state.
7. **Integration test:** run the actual Supabase Auth + PostgREST + Edge Function path in a disposable local Supabase stack with synthetic identities, and assert that list, detail, reveal, print, export and legacy fallback cannot bypass current authorization or server audit.
8. **PII-at-rest gate:** resolve the V103.69 plaintext `applicant_data.idc` issue, including beneficiary identifiers and all legacy readers/backups/exports. V103.96 response minimization alone does not encrypt stored data.

## Release decision

**Do not enable Registrar/Executive/Auditor Production access, do not enable full-ID reveal or PII-bearing print, and do not deploy the V103.96/V103.97 candidate as a live read path yet.** First wire the minimized list endpoint, remove broad legacy reads, implement audited detail/reveal, and complete real Supabase integration tests.

## Safety

This audit used repository source only. No live Supabase queries, user records, Auth changes, RLS changes, Storage/Vault changes, Edge Function deployment, Preview deployment, Production deployment, or merge were performed.
