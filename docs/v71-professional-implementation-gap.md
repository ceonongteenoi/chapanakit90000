# V71 Professional Application Integration Gap

**Date:** 2026-12-04  
**Inspection target:** `index.html` on `v71-current-schema-audit` (read-only source inspection).  
**Purpose:** Prevent the V71 release from being described as complete while the frontend, database, and security gates are still incomplete.

## Current verified application state

The current file is a large single-page application (~690 KB) and includes legacy pages for members, applications, finance, claims, audit, notifications, and an AI Assistant. It also contains the V71 Professional title/build metadata and a count-only Supabase schema diagnostic.

However, the current implementation is **not yet a production-ready shared Neon-backed application**:

1. The staff render path still displays a warning that transaction screens read from device/legacy data and that edits are not persisted to normalized `v67_*` tables in Supabase.
2. The Supabase client configuration explicitly sets `legacyKvDisabled=true`; the old KV sync path is intentionally disabled.
3. `V67Adapter.load()` and `v67LoadIntoState()` are read-only. A source search found only the function definition for `v67LoadIntoState`, not a call site in the current file.
4. The frontend contains no call to `/functions/v1/v70-sync`. The deployed Edge Function is therefore not the write path used by this frontend.
5. The diagnostic checks counts only. It does not implement normalized-table CRUD, transactional writes, or atomic idempotency.
6. Existing local pages are not evidence that the eleven approved V71 Professional modules are complete. The current source does not yet contain dedicated implementations for the approved Executive Dashboard, Member 360, Smart Receipt, Data Protection/Restore workflow, V71 AI Intelligence, multi-step approval, Smart Notification, four-tambon comparison, or System Health Monitor. Existing legacy finance/audit/AI pages may be reused only after their data contracts and permissions are verified.

## Approved V71 Professional scope

The following eleven deliverables remain the release scope:

1. Executive Dashboard for the chairperson.
2. Accounting and immutable audit history.
3. Member 360 profile.
4. Smart receipt lifecycle.
5. Data protection and tested restore.
6. V71 AI Intelligence.
7. Multi-step approval workflow.
8. Smart notifications.
9. Four-tambon comparison.
10. System health monitor.
11. Zero Data Loss Protection.

A feature is complete only when its data contract, permission checks, UI, audit behavior, and automated tests are all present. A visual page or a localStorage demo alone does not qualify.

## Required architecture for Neon

- Keep the Neon connection string and database credentials server-side only; never place them in `index.html`, localStorage, or browser-visible environment variables.
- If existing Supabase Auth is retained temporarily, verify the caller's Supabase access token server-side before any Neon query. Do not trust a browser-supplied user ID, role, tambon, or permission.
- Use a server-side API boundary (for example, a Vercel Function) to access Neon. Apply explicit per-request authorization and parameterized SQL.
- Establish a schema and migration baseline from the current production schema without copying production data into a development branch by assumption. The current Neon development project is not a Supabase Production clone.
- Preserve caller/tambon isolation at the database/API boundary. Do not replace it with a client-side filter.
- Implement a transactional write contract that commits business data, audit event, idempotency ledger state, and response together. Until that design is proven, keep all write paths disabled.
- Define and rehearse a backup/restore process with row-count and checksum verification before migration or go-live.

## Implementation sequence

### Gate A — Schema and identity parity
- Snapshot the production schema, table grants, RLS policies, helper functions, triggers, constraints, indexes, and enum/status values.
- Create a disposable Neon branch with the same schema contract; use synthetic test fixtures only.
- Decide and document the interim identity bridge (Supabase Auth token verification) and final identity ownership.

### Gate B — Secure API and atomic persistence
- Implement read-only Neon health/schema endpoints first.
- Implement role/tambon authorization tests before enabling CRUD.
- Design and test a single-transaction write routine for idempotency, business mutation, audit insert, and completion.
- Prove same-key replay, changed-payload rejection, concurrent duplicate safety, and rollback at every failure point.

### Gate C — Safe data migration
- Produce a source-to-target mapping for every business table and every relationship.
- Export/import only after a verified backup; preserve IDs, foreign keys, receipt numbers, status history, audit chain, and timestamps.
- Compare row counts and deterministic checksums table by table; reconcile every mismatch before cutover.

### Gate D — Feature implementation and regression
- Implement the eleven approved modules on the verified API/data contracts.
- Run tests for every role and all four tambons, including inactive users and permission overrides.
- Run desktop/mobile browser regression and test offline/reconnect, duplicate requests, concurrent writes, and recovery.

### Gate E — Release
- Enable leaked-password protection and clear security advisor findings.
- Verify backup/restore and rollback procedures.
- Require a clean CI build, passing staging tests, reviewed PR, and explicit release authorization before Production cutover.

## Current release decision

- Application code: **V71 foundation only; shared Neon persistence is not connected**.
- Existing Supabase normalized adapter: **read-only and not wired into the app state**.
- Neon production schema/data migration: **not started**.
- Atomic CRUD and idempotency: **not implemented**.
- Eleven V71 Professional modules: **not complete**.
- Security advisor: leaked-password protection remains disabled.
- Production: **untouched**.
- PR #5: **Draft; no merge or deployment**.

This gap report is a verified implementation status, not a claim that the requested product is finished.
