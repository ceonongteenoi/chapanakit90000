# V104.05 — Audited application read integration

**Status:** isolated frontend integration adapter; not yet wired into the legacy application screens.

## Purpose

Provide one UI-facing read boundary that composes the V103.99 audited list client and V104.02 audited review client. This is the first migration slice before replacing the existing application state and detail drawer data model.

## Included

- A UI-facing adapter composes the two existing caller-JWT browser clients.
- List and review operations receive fresh request UUIDs.
- List rows and detail records are copied into explicit, immutable UI view models.
- The adapter has no local/session storage access, cache, raw applicant_data mapping, legacy KV fallback, or write methods.
- Errors from the underlying clients remain fail-closed; the adapter does not manufacture empty application data.

## Validation

Workflow: .github/workflows/v10405-audited-application-read-integration.yml.

Synthetic Node tests cover list mapping, detail mapping, request-ID uniqueness, invalid application IDs, immutable view models, client configuration, and absence of storage/KV/raw-JSON/mutation paths. Existing V103.99 and V104.02 browser-client suites are also run.

## Deliberate non-activation

This increment does not modify index.html or the current V67Adapter. The current UI expects a broad legacy application object for screening, card images, documents, signatures, edits, decision actions, exports, undo history, member conversion and printing. Replacing that object before those workflows are redesigned would create incomplete or misleading screens.

The current Production loader still selects v67_applications.applicant_data, and the Admin-only legacy KV fallback remains in the old loader. Those are known blockers, not solved by this adapter. The next increments must migrate the inbox/list and read-only detail view to these DTOs, then separately gate or redesign decision, edit, print, export, undo, member-conversion and legacy-KV pathways before removing the raw read.

## Release gates

- V104.00 RPC and V104.01 Edge Function have disposable/static validation only; they are not deployed.
- No real Supabase Auth/PostgREST/Edge integration test has been run.
- No index.html consumer is enabled by this PR.
- V103.69 plaintext ID-at-rest remediation remains outstanding.

## Safety

No SQL migration, Supabase connection, production data, secrets, Auth/RLS/Storage/Vault change, Edge deployment, Preview/Production deployment, merge, or real-user data mutation.

Static source checks strip comments before scanning executable code, avoiding false positives from documentation text.

The request-ID provider is evaluated per operation; invalid IDs fail the request before the API client is invoked.
