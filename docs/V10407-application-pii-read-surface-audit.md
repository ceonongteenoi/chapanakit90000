# V104.07 — Application PII Read-Surface Audit

**Status:** source audit / remediation plan only. No runtime behavior is changed by this increment.

## Scope inspected

- `index.html` at the V104.06 integration head.
- V104.06 audited inbox module and its caller-JWT integration boundary.
- Existing application submit and read contracts referenced by the browser.

This is a source-level inventory, not a live database inspection or proof that every runtime path is unreachable.

## Confirmed remaining surfaces

| Surface | Source location / evidence | Risk | Required treatment |
|---|---|---|---|
| Generic normalized loader | `V67Adapter.load()` selects `v67_applications.applicant_data` in its explicit projection (around line 4637). | Full JSON payload enters browser memory. | Replace with a minimal list DTO; do not remove until dependent consumers are migrated. |
| Adapter mapping | Application rows map `a.applicant_data` into `S.apps[].data` (around line 4690). | Copies arbitrary applicant JSON into shared app state. | Separate summary model from purpose-authorized detail model. |
| Local persistence | `save()` serializes the complete `S` object to localStorage (around line 1936). | Any PII in state may persist on the device. | Define a PII-free persistence schema; prevent applicant payloads, card images, documents and signatures from entering it. |
| Undo history | `undoPush()` clones `S.apps` with the other state collections (around line 1942). | Retains applicant payloads in in-memory snapshots. | Replace generic snapshots with operation-specific, minimized undo records; disable undo for sensitive payloads until safe. |
| Application intake | `saveApp()` collects applicant fields and writes the record into `S.apps` outside Production (around lines 3350+). | Local preview/test data can contain full identity and beneficiary details. | Keep clearly isolated test mode; do not promote local writes to a production workflow. |
| Legacy application UI | Legacy drawer, review, decision, print and export functions remain in source. V104.06 routes the Applications page to the audited inbox and blocks the legacy print action. | Other entry points or shared helpers may still reference legacy records. | Trace every caller and action; keep legacy routes gated until a dedicated audited workflow exists. |
| Legacy KV | Loader remains in source; `legacyKvDisabled` defaults true and `sbSync()` exits when disabled. | Re-enabling would reintroduce broad payload synchronization. | Keep disabled; require separate security review before any future enablement. |

## V104.06 audited inbox boundary

The V104.06 inbox module uses the audited list/review integration, creates DOM nodes and writes API values through `textContent`. Its own module does not read `applicant_data`, localStorage, sessionStorage or the legacy KV endpoint. It fails closed when the audited API is unavailable.

This does **not** establish that the entire application is PII-safe: the generic adapter and legacy consumers still exist.

## Consumer migration order

1. **Dashboard and global counters:** identify every metric sourced from `S.apps`; replace only with server-side aggregate/count DTOs that enforce current role and tambon scope. Show an explicit unavailable/restricted state rather than calculating from incomplete data.
2. **Search:** create a bounded, audited search DTO with only the fields required for matching and display. Do not download raw applicant JSON for client-side search.
3. **Application review:** use the audited review DTO only for explicitly authorized detail fields. Reassess DOB, phone, address and beneficiary data by purpose and role before exposing them.
4. **Decisions and member conversion:** design separate audited command APIs with server-side re-authorization, canonical fund validation and atomic state changes. Do not reuse local `approve()` or legacy mutation handlers for Production.
5. **Documents and signatures:** separate metadata listing from signed-URL/file access; enforce parent application, tambon/fund scope, purpose and audit at the server boundary.
6. **Print/export:** create explicit, audited, field-allowlisted output contracts. Keep old print/export blocked until then.
7. **Persistence and undo:** remove applicant PII from generic browser persistence, backup, undo snapshots, logs and analytics; test that no sensitive payload is serialized.
8. **Retire broad loader:** only after all consumers have migrated and parity tests pass, remove `applicant_data` from the generic projection and mapping.

## Release gates

- No raw applicant JSON in generic browser projections or state.
- No full identity number or beneficiary sensitive fields in localStorage, sessionStorage, backups, undo snapshots, logs or analytics.
- Every PII reveal and every sensitive read is authorized against current active profile, effective permissions and current tambon scope, and is audited.
- Every replay path re-authorizes; cached or idempotent results must not bypass current authorization.
- Role matrix tests include Admin, Registrar with/without effective `applications.read`, wrong tambon, inactive profile, Treasurer, Executive and Auditor.
- Full migration replay and disposable PostgreSQL RLS tests pass; real Supabase Auth/PostgREST/Edge integration remains a separate gate.
- No Preview/Production deployment, live schema change, Vault secret, Auth/RLS change or data migration is implied by this audit.

## Result

V104.07 establishes the remaining read/persistence surface and a dependency-aware migration sequence. It intentionally makes no runtime changes, because removing `applicant_data` from the shared adapter before migrating its consumers would break existing workflows and could produce misleading partial views.
