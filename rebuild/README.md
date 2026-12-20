# Parallel Rebuild V1 — Architecture Blueprint

**Status:** planning baseline; no runtime implementation, database mutation, Preview, or deployment.
**Branch:** `rebuild/parallel-v1-blueprint`
**Production boundary:** existing Production website, Supabase project, schema, policies, Auth users, Storage objects, and business records are out of scope for this branch.

## 1. Objective

Build a replacement application in parallel with the existing four-tambon funeral-assistance system. The replacement must be independently testable and must not interrupt, write to, migrate, or otherwise alter Production. Production remains the system of record until a separately approved cutover.

## 2. Non-negotiable safety rules

1. Do not use the Production Supabase project for new-app writes, migrations, seed data, or test accounts.
2. Do not point the new app at Production Auth, Storage, RPCs, Edge Functions, or tables during development.
3. Use synthetic fixtures only until a separate non-production backend is provisioned and verified.
4. Do not copy personal data into development, Preview, logs, screenshots, fixtures, or issue comments.
5. No schema migration or data migration is in scope for the blueprint phase.
6. No merge to `main`, Vercel Preview, Production deployment, or cutover without explicit approval.
7. All business mutations in the new app must be server-authorized, scoped, audited, idempotent, and tested before being enabled.

## 3. Product domains

- Organization and tambons: four-tambon configuration, staff assignments, fund ownership and scope.
- Members: identity, contact details, membership state, fund memberships, beneficiary relationships, documents.
- Applications: original application form fields, submission, duplicate checks, review, return for correction, decision, withdrawal, history.
- Funds: funeral-assistance funds and welfare collection fund kept as distinct fund purposes and data boundaries.
- Collections and payments: payment records, allocation, arrears, reconciliation, correction trail.
- Expenses and claims: claimants, beneficiaries, evidence, review, approval, payment and audit trail.
- Receipts and documents: numbering sequences, templates, immutable issued copies, void/reissue history, access-controlled storage.
- Reports: operational, member, application, financial, audit, and Admin Intelligence views.
- Notifications: outbox-based delivery with retry and delivery status; LINE integration is a later optional adapter.

## 4. Core architecture

Use a modular application with explicit domain boundaries rather than one global mutable state object.

Suggested layers:
- Presentation: responsive routes, accessible components, form validation, loading/denied/failed/empty states.
- Application services: use cases such as register member, submit application, review application, record payment, issue receipt.
- Domain: fund rules, eligibility, duplicate policy, application state transitions, receipt numbering rules.
- Data access: typed repositories and explicit DTO projections; no direct database calls from UI components.
- Authorization: server-side policy checks for role, tambon, fund, record, and action.
- Audit and reliability: append-only audit events, idempotency keys, transactional writes, outbox delivery.

A missing or denied dataset must never be silently represented as an empty array or zero. Every query has an explicit state: `not_requested`, `loading`, `loaded`, `denied`, or `failed`.

## 5. Data model — logical starting point

The following are logical entities, not approved SQL migrations:
- `organizations`, `tambons`, `funds`, `fund_tambon_scopes`
- `profiles`, `role_assignments`, `role_capabilities`
- `members`, `member_funds`, `beneficiaries`, `member_documents`
- `applications`, `application_events`, `application_decisions`
- `payments`, `payment_allocations`, `receipt_sequences`, `receipts`
- `expenses`, `claims`, `claim_beneficiaries`, `levy_rounds`, `levy_items`
- `audit_events`, `notification_outbox`, `idempotency_records`

Use stable internal UUIDs and explicit foreign keys. Keep identity attributes and sensitive applicant payloads out of broad list DTOs. Use minimum-necessary projections for each screen and action.

## 6. Business rules to preserve

- A person may be a member in more than one fund where the rules allow it.
- A duplicate application within the same fund is blocked.
- A possible duplicate across different funds is a warning, not an automatic block.
- Fund purpose must be explicit. The welfare fund is collection-only until a separately approved policy enables applications.
- Role permissions and tambon/fund scope are separate dimensions. A role alone does not grant access to every tambon or fund.
- Admin capabilities must be explicitly enumerated and audited; no implicit bypass of approval or financial controls.
- Preserve the established application headings and original form semantics; use the prior preferred form layout only as a visual reference.
- Receipt numbering and templates must be defined per issuing group/fund and approved against the actual paper formats before implementation.

## 7. Initial role model to validate

Provisional roles: Admin, Registrar, Reviewer, Approver, Treasurer, Auditor, and Member Portal user.

Do not assume these labels grant access. Build a capability matrix with action, record scope, tambon scope, fund scope, and field-level sensitivity. Admin may manage configuration and users, but approval and financial actions must remain explicit capabilities with audit records and separation-of-duty rules where required.

## 8. Non-production environment gate

Before connecting a backend:
1. Confirm a separate Supabase project or isolated disposable database is available.
2. Confirm project reference, ownership, billing/usage implications, Auth configuration, Storage buckets, and backup/restore plan.
3. Confirm test credentials are synthetic and unrelated to Production.
4. Apply schema and RLS only to that isolated environment.
5. Test direct API access with synthetic JWTs for every role and negative scope case.
6. Keep Vercel deployment disabled until the owner explicitly authorizes an isolated Preview and confirms quota.

If no isolated backend is available, continue with local UI and synthetic repository adapters only.

## 9. Delivery phases and acceptance criteria

### Phase A — Blueprint and inventory
- Complete this document.
- Inventory existing business rules, form fields, receipt formats, roles, reports, and unresolved PRs.
- Classify old code as reuse, redesign, migrate later, or retire.
- Acceptance: every domain has an owner, data contract, permission boundary, and test plan.

### Phase B — UI shell and synthetic workflows
- Create responsive navigation, dashboard shell, sign-in mock, member list/detail, application list/detail, and settings shell.
- Use synthetic data only.
- Acceptance: no production credentials or endpoints in the build; all loading/error/empty states explicit.

### Phase C — Domain and authorization tests
- Implement pure domain rules and synthetic tests for duplicate policy, fund purpose, eligibility, state transitions, role/tambon/fund scope, and audit expectations.
- Acceptance: positive and negative cases pass; no business writes are enabled.

### Phase D — Isolated backend
- Only after the environment gate is satisfied, add schema, RLS, repositories, and transactional services to the separate backend.
- Acceptance: direct API authorization tests pass, including cross-tambon and cross-fund denial, idempotency, concurrent duplicate submission, and audit atomicity.

### Phase E — Read-only comparison
- Prepare a controlled, privacy-preserving reconciliation plan.
- Any real-data comparison requires a separately approved secure process; never export PII to development.
- Acceptance: counts and relationships reconcile with documented exceptions and no silent loss.

### Phase F — Cutover proposal
- Produce backup, rollback, downtime, DNS, Auth, Storage, and data migration plan.
- Acceptance: owner approves each step. No automatic cutover.

## 10. Immediate next work

1. Review the open PR backlog and identify dependencies, superseded work, and PRs that must remain separate.
2. Produce a screen-by-screen information architecture and user journey.
3. Define field-level DTOs and capability matrix.
4. Build the new UI shell with synthetic data on this branch only.

## 11. Explicitly not done

- No Production code or data changed.
- No Supabase schema, RLS, Auth, Storage, or Edge Function changed.
- No data was copied or migrated.
- No Vercel Preview or Production deployment created.
- No PR has been merged.
