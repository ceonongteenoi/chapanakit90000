# V103 — Master Development Checklist

## Status and scope

Planning artifact created after PR #270 was merged into `main` on 2026-12-20.
This checklist is a project control document, not a claim that the listed features are implemented or production-ready.

- Baseline: `main` at merge commit `f6c231a17795ad458e90fc5cf41459b29d38c4d0`.
- PR #270 merged; its payment-proof work is primarily source audit, design contracts, documentation, and test-readiness work.
- V102.26 and V102.27 are present on `main`.
- The merge commit has no GitHub Actions workflow run in the current lookup. A Vercel status context reports success, but that alone does not establish application test coverage or production readiness.
- No application runtime, SQL, RLS, Storage, Edge Function, Auth, secrets, or production data changes are included in this V103 checklist commit.
- No Preview, Deploy, or Production operation is authorized by this document.

Status labels:
- **DONE (audit/design):** source review or documented contract exists; not equivalent to implementation.
- **TODO:** implementation or verification remains.
- **DECISION:** requires explicit business-owner confirmation.
- **VERIFY:** current implementation status must be rechecked against source and disposable tests before being called complete.

## P0 — Financial correctness and proof security

### Receipt numbering and payment identity
- [x] **DONE (audit/design):** distinguish immutable payment identity from human-facing receipt number.
- [x] **DONE (audit/design):** identify legacy shared receipt counter and global `v67_payments.receipt_no` uniqueness as incompatible with per-fund numbering.
- [ ] **DECISION:** define receipt series scope: per fund, per Buddhist year, and fund-specific prefix policy.
- [ ] **DECISION:** decide whether donations use a separate receipt series from payments.
- [ ] **TODO:** design server-side atomic sequence allocation with concurrency safety and idempotent retries.
- [ ] **TODO:** design normalized uniqueness constraints matching the approved numbering scope.
- [ ] **TODO:** preserve historical receipt numbers; never silently renumber old receipts.
- [ ] **TODO:** define void/reissue/cancelled receipt behavior and audit requirements.

### Payment-to-receipt mapping and migration
- [x] **DONE (audit/design):** identify that receipt number, member, amount, and date are not safe standalone migration keys.
- [x] **DONE (audit/design):** propose source namespace + immutable source record ID and one-to-one canonical crosswalk.
- [ ] **TODO:** implement crosswalk only after schema review and disposable-environment tests.
- [ ] **TODO:** quarantine missing, duplicate, conflicting, or ambiguous legacy mappings for operator review.
- [ ] **TODO:** keep `v67_payments` and `v70_donations` source namespaces separate.

### Payment proof lifecycle
- [x] **DONE (audit/design):** document legacy browser-side file rules and attachment paths (V102.26).
- [x] **DONE (audit/design):** document shared asset versus per-payment association model (V102.27).
- [ ] **DECISION:** approve accepted formats and maximum original/stored byte sizes.
- [ ] **DECISION:** define Collector upload permission: none, first attachment only, or attachment plus replacement.
- [ ] **DECISION:** decide whether replacement requires a reason.
- [ ] **DECISION:** define Member and oversight-role visibility.
- [ ] **DECISION:** define proof retention/access after void or refund.
- [ ] **TODO:** implement server-side byte/signature/MIME/hash validation and private storage boundary.
- [ ] **TODO:** implement pending/reserve, finalize, signed-read, replace/version, quarantine/restore, and reconciliation operations.
- [ ] **TODO:** enforce one active proof association per payment; allow shared assets only where explicitly authorized.
- [ ] **TODO:** make authorization, association changes, and audit writes atomic; prevent cross-fund and cross-tambon access.
- [ ] **TODO:** test concurrent attach/replace, direct storage access denial, idempotency, audit rollback, and retained prior versions.

## P1 — Core membership and fund workflows

### Member records and applications
- [ ] **VERIFY:** member create/edit/search, duplicate checks, status changes, and audit trail.
- [ ] **VERIFY:** preserve original application headings and the real Lat Bua Khao application content.
- [ ] **VERIFY:** application print layout against the preferred V98 reference, including font sizing and blue signature presentation.
- [ ] **VERIFY:** beneficiary prefix and ID-card expiry fields.
- [ ] **VERIFY:** age limit and application-period settings.
- [ ] **VERIFY:** Thai ID-card formatting and OCR behavior; confirm extracted fields are reviewed before save.
- [ ] **VERIFY:** member self-check flow and its identity verification safeguards.

### Fund separation and eligibility
- [ ] **VERIFY:** distinct data boundaries for the four-tambon funeral fund and Lat Bua Khao welfare fund.
- [ ] **VERIFY:** fund-specific application eligibility and role rules.
- [ ] **VERIFY:** duplicate within the same fund blocks a second application; duplicate across different funds produces a warning only.
- [ ] **VERIFY:** welfare fund remains collection-only unless the business owner approves an application workflow.
- [ ] **VERIFY:** fund selector and all reports consistently filter by fund/tambon.

## P1 — Roles, access control, and operational safety

- [ ] **VERIFY:** Admin has full administrative authority while all actions remain auditable.
- [ ] **VERIFY:** role permissions for Executive, Treasurer, Registrar, Collector, Auditor, and Member match actual job duties.
- [ ] **VERIFY:** every server-side operation checks the active profile and current scope, not only stale JWT metadata or frontend visibility.
- [ ] **VERIFY:** role downgrade, account suspension, password reset, and session revocation take effect consistently.
- [ ] **VERIFY:** storage and API access cannot cross fund/tambon boundaries.
- [ ] **TODO:** close or document obsolete administrative endpoints only after caller/dependency review.
- [ ] **TODO:** run negative authorization tests for every role and resource type.

## P1 — Finance, reporting, and reconciliation

- [ ] **VERIFY:** collection, monthly dues, levy, entry fee, donation, void, refund, and adjustment flows.
- [ ] **VERIFY:** reports reconcile to payment-level records and receipt-level totals.
- [ ] **VERIFY:** Admin Intelligence Center is separate from the normal dashboard and uses real data only.
- [ ] **VERIFY:** report exports, filters, date ranges, fund/tambon scoping, and audit trails.
- [ ] **TODO:** implement reconciliation views for unmatched legacy payments, receipts, donations, and proof associations.

## P2 — Notifications and member self-service

- [ ] **VERIFY:** LINE Official Account integration requirements and available credentials/configuration without exposing secrets.
- [ ] **TODO:** design opt-in notification events, delivery logs, retry handling, and manual-send fallback.
- [ ] **VERIFY:** member self-service identity checks, rate limits, privacy boundaries, and access to own records only.

## P2 — UI, responsive behavior, and accessibility

- [ ] **VERIFY:** mobile and desktop layouts for every operational role.
- [ ] **VERIFY:** high-contrast visual hierarchy, readable Thai typography, login presentation, and keyboard/accessibility behavior.
- [ ] **VERIFY:** form validation, loading/error/empty states, and prevention of accidental duplicate submissions.
- [ ] **VERIFY:** animations do not obstruct data entry or reduce performance on mobile.

## Release and test gates

- [ ] **TODO:** run source-contract tests on the current head and confirm a workflow run for the exact commit.
- [ ] **TODO:** run disposable PostgreSQL tests for constraints, numbering concurrency, crosswalk, and rollback behavior.
- [ ] **TODO:** run disposable Supabase integration tests for Auth/GoTrue, PostgREST, Storage, Edge Functions, signed URLs, and real byte validation.
- [ ] **TODO:** verify backup/restore and rollback procedures before any production migration.
- [ ] **TODO:** perform role-by-role acceptance testing using synthetic data.
- [ ] **DECISION:** obtain explicit approval for any schema, RLS, Storage, Edge Function, Auth, or Production change.
- [ ] **DECISION:** obtain separate explicit approval before Preview, Merge, or Deploy when those actions are proposed.

## Recommended execution order

1. Close the outstanding business decisions for receipt series and proof permissions.
2. Produce a reviewed schema/API migration proposal; do not apply it to Production.
3. Build and test the receipt allocator and payment crosswalk in a disposable environment.
4. Build the proof lifecycle and authorization boundary in a disposable Supabase environment.
5. Verify member/fund/role workflows and financial reconciliation.
6. Complete reporting, LINE notifications, self-service, and UI acceptance.
7. Prepare a release review with exact commits, test evidence, migration/rollback plan, and explicit approval gates.

## Important boundary

This checklist does not authorize Production writes, data cleanup, migrations, RLS/Storage changes, Edge Function deployment, Auth changes, secret rotation, Vercel Preview, deployment, or merging. Any such step must be proposed with its exact scope and wait for explicit approval.
