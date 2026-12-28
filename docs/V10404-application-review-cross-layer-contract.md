# V104.04 — Cross-layer application review contract

**Status:** source-contract test candidate. It does not alter application runtime or enable the review UI.

## Purpose

V104.00 (SQL), V104.01 (caller-JWT Edge Function), and V104.02 (browser client) were tested in separate layers. Separate unit tests can pass while their field names, nested DTO shape, RPC name, or endpoint path drift apart. This increment adds a source-level contract test that compares the SQL DTO output keys with the Edge and browser allowlists.

## Checks

- SQL application DTO keys equal the V104.01 Edge allowlist and V104.02 browser allowlist.
- SQL applicant DTO keys equal the Edge and browser applicant allowlists.
- Fund and beneficiary nested objects remain limited to their approved fields.
- SQL response envelope, Edge RPC name/purpose, and browser endpoint path agree.
- Authorization continues to derive actor from `auth.uid()`, lock the active profile/application rows, check the canonical `applications.read` permission for Registrar, and write private audit records.
- Raw ID, raw `applicant_data`, health, card, signature, OCR, and beneficiary contact fields are not admitted to the response contract.

## Validation

Workflow: `.github/workflows/v10404-application-review-cross-layer-contract.yml`.

This is a static contract test plus the existing V104.01 and V104.02 Node tests. It is not a substitute for disposable PostgreSQL replay or real Supabase Auth/PostgREST integration.

## Deliberate non-activation

No change to `index.html`, no frontend loader replacement, no localStorage/sessionStorage change, and no enablement of detail drawer, reveal, print or export. The broad `applicant_data` read and legacy KV fallback remain explicitly tracked blockers for a later frontend migration.

## Safety

No SQL migration, Supabase connection, real data, secret, Auth/RLS/Storage/Vault change, Edge deployment, Preview/Production deployment, or merge.
