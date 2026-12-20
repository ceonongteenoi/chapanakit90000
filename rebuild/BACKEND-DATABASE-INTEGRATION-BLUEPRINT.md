# Backend & Database Integration Blueprint

Status: **Read-only discovery complete; design only. No Production changes authorized or performed.**
Project: `yskgbuytmmwhpdgdvgzz` (`chapanakit90000`)
Observed: 2026-12-20 UTC
Target branch: `rebuild/parallel-v1-blueprint`

## 1. Evidence and scope

This blueprint is based on the live Supabase project metadata, public-schema table/column inventory, migration history, public RLS policy definitions, Security Advisor output, Edge Function inventory, and read-only source inspection of selected functions. It intentionally does not include member-level records, national identifiers, credentials, secrets, or private document contents.

- Project status: `ACTIVE_HEALTHY`; PostgreSQL 17.12.0.002; region `ap-northeast-1`.
- Public schema: 25 tables observed. All 25 report RLS enabled in the table inventory.
- Migration history includes the V67 core schema, V70 scope/sync work, and later V100/V101 hardening through 2026-12-18.
- Public policy catalog is present and uses server-side helper functions such as `private.v67_profile_role()`, `private.v67_profile_tambon()`, `private.v67_profile_member()`, and `private.v67_has_permission()`.
- Five active Edge Functions were listed. Three require platform JWT verification; `member-portal` and `admin-users` have `verify_jwt=false` and implement their own request authentication paths. These paths must remain covered by negative security tests.
- Security Advisor findings are recorded in section 7. Advisor findings are not automatically proof of exploitability.

## 2. Existing canonical schema — reuse, do not duplicate

| Domain | Existing objects | Integration decision |
|---|---|---|
| Geography | `v67_tambons` | Reuse the four configured tambon records; do not create a second tambon table. |
| Identity / staff | `auth.users`, `v67_profiles` | Auth identity remains in Supabase Auth; staff role, active state, tambon/member scope and permission overrides remain in the profile/authorization layer. Never trust browser role labels. |
| Members | `v67_members`, `v67_member_beneficiaries` | Reuse encrypted/hash identity fields and member relationships. Do not duplicate national-ID plaintext into new tables or logs. |
| Fund membership | `v67_funds`, `v67_member_funds` | Reuse fund and membership relationships; preserve central-vs-tambon fund semantics and cross-fund membership rules. |
| Applications | `v67_applications`, `v67_member_requests`, `v67_documents` | Reuse existing application and member-request models. Confirm original application field contract before altering JSON payload shape. |
| Payments / receipts | `v67_payments`, `v70_donations` | These are distinct existing payment/donation records. Do not merge them or reset receipt numbering until receipt scope and legacy references are reconciled. |
| Claims / levy | `v67_claims`, `v67_claim_beneficiaries`, `v67_levy_rounds`, `v67_levy_items` | Reuse the existing claim and levy lifecycle. |
| Expenses | `v67_expenses` | Reuse existing ledger-related expense records; preserve approval/payout attribution. |
| Documents | `v67_documents` | Reuse metadata references; storage bucket/path access must be separately verified as private and scoped. |
| Approvals | `v67_approval_requests` | Existing request table is not a substitute for the richer governance workflow until lifecycle/version/evidence fields are reconciled. |
| Audit | `v67_audit_events` | Existing append-oriented, hash-linked audit history is a critical system dependency. Never rewrite or reset it. |
| Notifications | `v67_notification_outbox` | Reuse as an outbox starting point; validate durable worker, idempotency, delivery status, retries and dead-letter behavior before production delivery. |
| Member portal | `v67_member_portal_credentials`, `v67_member_portal_sessions`, `v67_member_portal_events` | Reuse the isolated member portal model; credentials, sessions and events are explicitly denied to direct anon/authenticated table access by RLS policies. |
| Settings / compatibility | `v67_app_settings`, `kv` | Treat `kv` as legacy compatibility only; do not make it the new configuration source without reviewing its backup and policy history. |
| Sync | `v70_sync_operations` | Reuse the existing sync-operation ledger; direct client access is denied by RLS. |
| Welfare donation | `v70_donations` | Treat as collection/donation workflow only. Do not enable welfare application submission/review/approval while business policy remains collection-only. |

## 3. Observed data-footprint metadata

The table inventory reported nonzero row counts for `v67_tambons` (4), `v67_profiles` (3), `v67_funds` (5), `v67_expenses` (11), `v67_audit_events` (7,719), and `kv` (14). The remaining listed public tables reported zero rows at discovery time. These are inventory counts only, not a data-quality certification; they may change after the observation.

The fact that several operational tables report zero rows must not be interpreted as permission to import, seed, reset, or overwrite records. The existing audit history and backup objects must be preserved.

## 4. Integration architecture

1. **UI / browser:** presentation and client-side validation only. Never authoritatively sets actor, role, fund scope, tambon scope, approval status, financial balance, or evidence integrity.
2. **Authenticated request boundary:** validate the actual Supabase session or the explicitly designed member-portal session. Reject missing, expired, revoked, inactive, or malformed identity.
3. **Authorization service:** derive role/capabilities and fund/tambon/member scope from trusted server-side records. Keep Admin operationally capable while retaining reason capture, audit, legal hold, and separation-of-duties requirements.
4. **Domain operations:** call existing tables/functions through narrow domain operations. Use transactions for payment, receipt, expense, claim and levy state changes; use idempotency and concurrency/version checks.
5. **Audit/outbox:** append audit events in the same transaction as the protected mutation where possible; enqueue notifications transactionally and deliver asynchronously with recipient-scope checks.
6. **Storage:** keep document/evidence objects private; authorize metadata and object access independently. Verify file ownership, version/hash and legal-hold state before release or deletion.
7. **Observability/recovery:** correlate requests, audit events and outbox jobs without logging national IDs, PINs, access tokens, signed URLs or private document content. Prove backup restore and rollback in a non-production environment.

## 5. Required domain invariants

- Same-fund duplicate application: server-side block; cross-fund duplicate: warning only, subject to confirmed business rules.
- Welfare fund remains collection-only; application commands must be denied at the server boundary.
- Fund and tambon scope must be checked against both the target member and target fund, not merely a client-selected fund ID.
- A member account can read only its own member-linked data.
- Financial writes are transactional, idempotent, attributable and reconcilable. Receipt numbering scope is unresolved and must be approved before changing sequence behavior.
- Approval authority, delegation, independent review and separation of duties are server-enforced. Admin status does not bypass evidence, scope, reason or immutable audit.
- Corrections are explicit, reasoned, version-checked events; do not silently overwrite identity/fund relationships.
- Notifications are not proof of approval or delivery until the provider response is verified and persisted.

## 6. Migration and implementation sequence

| Stage | Work | Gate |
|---|---|---|
| A | Freeze and document the discovered schema, policies, function signatures and storage configuration | Read-only evidence reviewed |
| B | Map current application code and UI contracts to existing tables/functions | No duplicate entities; field mapping approved |
| C | Create isolated non-production schema/branch and synthetic fixtures | Production data remains untouched |
| D | Implement server-side domain adapters and negative authorization tests | Security review and automated tests pass |
| E | Test transactions, idempotency, concurrency, audit chain, outbox retry and restore | Non-production acceptance signed off |
| F | Reconcile legacy data and run a reversible migration rehearsal | Backup, row-count and checksum reconciliation |
| G | User approval for any Production schema/data change, Preview, Merge or Deploy | Explicit approval per action |

No migration SQL is proposed in this document. The first implementation task should be a code-to-schema mapping and function contract review, not new table creation.

## 7. Security review findings (2026-12-20)

### Finding A — SECURITY DEFINER correction function

Security Advisor reported one externally callable `SECURITY DEFINER` function:
`public.v67_admin_correct_member_fund_relationship(...)`.

Read-only source inspection found that it:
- requires `auth.uid()` and an active profile role of `admin`;
- requires a 10–1,000 character correction reason;
- locks the target relationship row and verifies expected old member/fund IDs;
- verifies target member/fund existence and active-fund condition;
- performs the correction and appends a hash-linked audit event in the same transaction.

This is a privileged operation and should remain narrowly executable. Before production integration, verify exact EXECUTE grants for `anon`, `authenticated` and `PUBLIC`, confirm the helper role lookup cannot be forged, and add negative tests for non-Admin, inactive Admin, stale expected IDs, invalid targets and audit failure. Do not change the function or grants as part of this blueprint.

### Finding B — Leaked password protection disabled

Security Advisor reports Supabase Auth leaked-password protection is disabled. This is a platform authentication setting, not a schema defect. Review impact on existing sign-in and password-reset flows, then enable only through an approved configuration change and verify expected rejection behavior in a non-production test first.

### Finding C — RLS enabled without policies in backup schema

Advisor reported 12 `maintenance_backup` tables with RLS enabled and no policies. These appear to be backup copies, not the 25 public application tables. Keep backup schema unexposed and verify schema/API exposure and grants. Do not add broad policies merely to clear the warning; do not delete backup tables without a separately approved retention decision.

### Finding D — Custom-auth Edge Functions

`member-portal` and `admin-users` have platform `verify_jwt=false`. Source inspection confirms they perform manual authentication: member portal uses its own hashed, expiring session token for member actions and validates staff bearer tokens with Auth for staff-only actions; admin-users calls `auth.getUser(token)` and checks active Admin app metadata. These are custom security boundaries and need explicit malformed-token, expired/revoked-session, inactive-user, role-tampering, rate-limit, CORS and scope-negative tests. Do not switch JWT verification blindly because that could break the intended member-token protocol.

## 8. Open questions / approval gates

- Confirm whether the current production UI still uses `kv`, `v67_*` tables, or a mixed compatibility path.
- Confirm exact original application fields and their mapping into `v67_applications.applicant_data`.
- Decide receipt sequence scope separately for each group/fund before any numbering reset.
- Verify Storage bucket privacy and policies, all function grants, and current API exposure settings.
- Confirm the official authority matrix and welfare collection-only policy with the organization.
- Obtain explicit approval before any production write, schema migration, import, deployment, Preview or Merge.

## 9. Explicit non-actions

No SQL writes, schema changes, migration application, seed/import, data reset, Edge Function deployment, Auth setting change, policy/grant change, Storage change, Preview, Merge or Production deployment was performed.


## 10. Code-to-Schema Findings

See `CODE-TO-SCHEMA-MAPPING.md` for the source-backed page/table map and blockers. The highest-priority blockers are broad browser-side `applicant_data`/member PII projection, missing relational fund identity and duplicate invariant for applications, Storage object policies that do not visibly enforce document-row scope, and non-transactional V70 sync ledger/domain writes. Rebuild V1 remains synthetic and disconnected.


## 11. Server-side API Contract & Security Design

See `SERVER-SIDE-API-CONTRACT.md` for the proposed route registry, minimal DTO contracts, server-derived authorization, application invariants, transactional finance/receipt commands, Storage authorization, idempotency, error model and implementation gates. These contracts are design-only; no endpoint is live or connected to Rebuild V1.


## 12. API-to-Database Implementation Matrix

See `API-TO-DATABASE-IMPLEMENTATION-MATRIX.md` for route-by-route mapping to existing V67/V70 tables, current Edge Functions, proposed transactional commands, RLS checkpoints, blockers and implementation gates. The matrix is traceability/design only; no API or database change is implied.


## 13. RLS and Edge Function security audit

See `RLS-EDGE-SECURITY-AUDIT.md` for current read-only inspection of deployed function source, RLS policies, grants, Storage object policies and release blockers. Key P0 findings: Storage object policies do not bind objects to document metadata/parent scope; generic sync accepts application, claim and expense workflow status fields; and Treasurer/Admin hard-delete policies conflict with immutable financial history. This is a static audit only, not runtime authorization proof.


## 14. P0 remediation execution plan

The concrete, non-production-only sequence is documented in `P0-SECURITY-REMEDIATION-PLAN.md`. Do not create migrations or deploy functions from this document directly. First establish an isolated staging project, restore a schema-only backup, generate migration filenames with the Supabase CLI, implement Storage intent/finalize/download, dedicated workflow commands and financial reversal/archive, then run P0-01..P0-40. Production remains gated by separate explicit approval.
