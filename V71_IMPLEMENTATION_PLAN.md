# V71 Professional — Development Plan and Live-System Audit

## Approved direction
Build V71 Professional by combining:
- V70.5 core system: member registry, applications, claims, payments, expenses, funds, audit, roles, and legacy compatibility.
- Approved Reference UI: blue / white / champagne-gold palette, spacious Soft 3D cards, 3×3 home shortcuts, recent activity, AI assistant panel, and mobile dock.

The V71 work is isolated on branch `v71-professional`, created from `development`. The production/default branch is not changed.

## Read-only Supabase audit (2026-12-04)
Project: `chapanakit90000` (`yskgbuytmmwhpdgdvgzz`)
- Project state: ACTIVE_HEALTHY
- Public tables: 25; all 25 report RLS enabled.
- `v67_tambons`: 4 rows
- `v67_members`: 460 rows
- `v67_payments`: 3,351 rows
- `v67_applications`: 24 rows
- `v67_claims`: 12 rows
- `v67_expenses`: 11 rows
- `v67_profiles`: 3 rows
- `v67_audit_events`: 3,865 rows
- Edge Functions active: `v70-sync`, `admin-users`, `member-portal`, `staff-admin`, `v67-user-admin`.
- Security advisor warning: leaked-password protection is disabled.
- Migration history includes `v67_import_synthetic_*` migrations. Data provenance must be reconciled before any production migration or cleanup.

## Confirmed implementation gap
The frontend's `V67Adapter` is explicitly read-only. A `v70-sync` Edge Function exists and implements an allowlisted, idempotent write path, but the current browser UI is not yet wired end-to-end to that API. Do not simply switch on direct table writes; all writes must pass through authenticated permission checks and RLS.

## Workstreams
1. Data provenance and backup/restore validation.
2. Auth and authorization: server-side profile authority, four-tambon scope, least privilege.
3. CRUD integration: member, payment, expense, claim, member-fund, beneficiary, donation.
4. Financial integrity: unique receipt numbers, void reasons, approval trails, reconciliation, period close.
5. Member lifecycle: duplicate detection, beneficiary records, archive/restore, change history.
6. Documents: private storage, signed URLs, access scope, retention.
7. Audit and notifications: server-side immutable audit, retryable outbox, failure visibility.
8. AI/reporting: read-only by default, permission-filtered data, traceable source references.
9. Responsive UI: one design system across every module.
10. QA and release: role matrix, cross-tambon negative tests, duplicate/idempotency tests, backup restore, browser/device checks.

## Release gates
- Never delete or overwrite existing member or finance records during the upgrade.
- Do not migrate or merge data until synthetic-vs-real provenance is confirmed and a tested backup exists.
- Do not expose service-role/secret keys to the browser.
- No production deployment until authenticated CRUD, RLS, role matrix, four-tambon isolation, and restore tests pass.
- Keep Neon isolated for development/testing; Supabase remains the production source of truth unless a deliberate migration plan is approved.

## Current artifact
A V71 Professional foundation HTML file has been produced separately for review. It retains the V70.5 business logic and read-only database adapter, removes visible demo credentials from the login page, updates release metadata, and applies consistent spacing/accessibility refinements. It is not yet a production release.
