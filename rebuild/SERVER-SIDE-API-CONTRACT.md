# Server-side API Contract & Security Design

Status: **Proposed contract only — not implemented, deployed, or connected to Rebuild V1.**
Date: 2026-12-20
Repository: `ceonongteenoi/chapanakit90000`
Target branch: `rebuild/parallel-v1-blueprint`
Canonical data project: `yskgbuytmmwhpdgdvgzz`

## 1. Purpose and non-goals

This document defines the proposed trusted server boundary between Rebuild V1 and the existing V67/V70 database. It is a design contract, not a claim that these routes, RPCs, DTOs, policies, or transactions currently exist.

- Browser code may render, filter already-authorized data, and perform convenience validation. It must not choose the authoritative actor, role, fund/tambon scope, approval authority, balance, receipt number, or evidence state.
- The server derives staff identity from the validated Supabase access token and the active `v67_profiles` row. Member self-service continues to use its separately authenticated member-portal session; it must not be conflated with staff JWT authentication.
- All route names below are proposed logical operations. They may be implemented as Edge Function routes, RPCs, or a server API facade after implementation review.
- Do not create duplicate domain tables or copy raw PII into a new generic API store.
- No route in this document is live. Rebuild V1 remains synthetic/browser-memory-only until a separate integration authorization and non-production implementation plan are approved.

## 2. Common request envelope

Every write command must accept a server-validated request envelope equivalent to:

| Field | Required | Contract |
|---|---:|---|
| `command_id` | Yes | Client-generated UUID used as the idempotency key; unique per actor and command namespace |
| `expected_version` | Conditional | Required for updates to versioned records; stale version returns conflict |
| `reason` | Conditional | Required for privileged correction, reversal, override, rejection, delegation, or destructive lifecycle action |
| `evidence_refs` | Conditional | References to authorized, immutable document/evidence metadata; never raw client-supplied storage paths as proof |
| `payload` | Yes | Strict schema for the specific command; unknown fields rejected |
| `client_context` | Optional | Non-authoritative trace/correlation metadata only; never accepted as actor, role, or scope |

The server obtains `actor_id`, role, active state, permission overrides, tambon scope, and delegated authority from trusted records. Any actor/scope fields supplied by the browser are ignored or rejected.

## 3. Common response and error envelope

Success responses should return a stable command result:

- `request_id`: server-generated trace identifier.
- `command_id`: echoed idempotency key.
- `status`: `succeeded`, `accepted`, or `requires_reconciliation`.
- `data`: purpose-limited DTO or command receipt.
- `record_version`: new version where applicable.
- `audit_ref`: immutable audit event reference where the operation changes protected state.

Errors use a stable machine-readable `code`, safe Thai/English `message`, `request_id`, and optional field-level `details`. Do not return SQL, stack traces, secrets, raw policy expressions, national-ID values, or other users' data.

| HTTP class | Error code examples | Meaning |
|---|---|---|
| 400 | `VALIDATION_ERROR`, `UNKNOWN_FIELD` | Payload/schema invalid |
| 401 | `AUTH_REQUIRED`, `SESSION_EXPIRED`, `SESSION_REVOKED` | Identity/session invalid |
| 403 | `ROLE_FORBIDDEN`, `SCOPE_FORBIDDEN`, `PURPOSE_FORBIDDEN` | Authenticated but not authorized |
| 404 | `NOT_FOUND` | Missing or intentionally concealed out-of-scope resource |
| 409 | `VERSION_CONFLICT`, `DUPLICATE_APPLICATION`, `IDEMPOTENCY_CONFLICT`, `STATE_CONFLICT` | Concurrent or invariant conflict |
| 422 | `WORKFLOW_DISABLED`, `SEPARATION_OF_DUTIES`, `EVIDENCE_INVALID` | Business rule prevents command |
| 429 | `RATE_LIMITED` | Request rate exceeded |
| 503 | `DEPENDENCY_UNAVAILABLE`, `RECONCILIATION_REQUIRED` | Dependency unavailable or outcome uncertain |

Never turn an uncertain financial write into a blind retry. Return `RECONCILIATION_REQUIRED` with the command reference and reconcile the idempotency ledger before any retry.

## 4. Read DTO contracts — field minimization

These are logical DTO shapes, not existing database table definitions. Only include fields required for the caller's current screen and purpose. Omit null/unauthorized fields rather than sending broad raw rows.

### 4.1 Member list DTO

Allowed baseline fields:
- `member_id`, `member_no`, `display_name`, `membership_status`
- `tambon_id` and display label only when within caller scope
- `fund_memberships[]`: `fund_id`, `fund_label`, `status`
- `record_version`, `updated_at`

Not included in list DTO: national-ID value/hash/ciphertext, full DOB, phone, address, beneficiary identity/bank details, free-form notes, raw legacy JSON, document paths.

### 4.2 Member detail DTO

Return only the fields needed for the specific authorized task. Contact data, full date of birth, beneficiary data, and sensitive identity attributes require an explicit capability and purpose. Mask national-ID display; never return ciphertext or plaintext identity material to a general UI DTO. Separate profile editing from beneficiary/bank-detail access.

### 4.3 Application list DTO

Allowed baseline fields:
- `application_id`, `application_no`, `application_status`, `submitted_at`
- `applicant_member_id`, masked/display name only as permitted
- `fund_id` and `tambon_id` resolved by trusted server-side mapping
- `missing_document_count`, `pending_step`, `record_version`

Never include raw `applicant_data` JSONB in a list response.

### 4.4 Application detail DTO

Return a field allowlist derived from the approved original application form version. Include a `form_template_id` and `form_template_version` so the renderer knows the exact original form contract. Sensitive fields must be separately authorized and purpose-bound. Unknown JSON keys are not automatically exposed merely because they exist in `applicant_data`.

### 4.5 Finance, receipt, claim and expense DTOs

- Finance summary: scoped totals and counts, currency, as-of timestamp, aggregation version; no unrelated member PII.
- Payment detail: payment ID, member/fund references, amount, method, status, paid timestamp, receipt reference and version. Mask payer/contact fields unless necessary.
- Receipt snapshot: immutable issued content snapshot, number, sequence scope, issue time, source payment/donation reference, template version, issuer and void/reissue lineage. Do not derive historical receipt output from mutable member data.
- Claim detail: claim status, relevant member/fund references, amount, decision state, authorized beneficiary projection and evidence references. Bank details require a dedicated permission and audited purpose.
- Expense detail: expense ID, fund/tambon, category, payee display, amount, status, linked claim/payment reference, approval/payout attribution and version. Avoid exposing full bank details in list/report DTOs.

### 4.6 Reports, notifications and audit DTOs

- Reports are server-aggregated, scope-filtered and redacted. Every export records requester, filters, scope, purpose, timestamp and generated artifact reference.
- Notification DTO returns only the recipient's authorized message metadata and safe content. Admin cross-recipient inspection requires explicit capability, scope and audit.
- Audit DTO returns event metadata and verified chain status, not secrets or raw sensitive payloads. Audit writes are append-only; no client edit/delete route.

## 5. Proposed logical route registry

All routes below are **proposed and inactive**. Implementation must use the common envelope, server-derived identity/scope, strict schemas, audit and idempotency rules.

| Domain | Proposed operation | Access intent | Required controls |
|---|---|---|---|
| Overview | `GET /api/v1/overview` | Scoped dashboard aggregate | Server aggregation, scope, redaction, as-of time |
| Members | `GET /api/v1/members`, `GET /api/v1/members/{id}` | Member list/detail | DTO allowlist, scope, purpose-bound sensitive fields |
| Members | `POST /api/v1/members`, `PATCH /api/v1/members/{id}` | Create/update member | Strict field schema, version check, duplicate identity resolution, audit |
| Applications | `GET /api/v1/applications`, `GET /api/v1/applications/{id}` | Application list/detail | Trusted fund mapping, minimal DTO, scope |
| Applications | `POST /api/v1/applications/duplicate-check` | Preflight warning | Informational only; command must repeat check atomically |
| Applications | `POST /api/v1/applications/{id}/submit` | Submit | Fund rule, same-fund invariant, document validation, idempotency |
| Applications | `POST /api/v1/applications/{id}/review` | Review | Reviewer capability, state/version, evidence and audit |
| Applications | `POST /api/v1/applications/{id}/decide` | Approve/reject | Authority matrix, separation of duties, reason/evidence, atomic transition |
| Funds | `GET /api/v1/funds`, `PATCH /api/v1/funds/{id}` | Read/configure funds | Admin/authorized capability, configuration version and audit |
| Finance | `GET /api/v1/finance/summary`, `GET /api/v1/payments` | Scoped finance reads | Aggregate/detail DTO split, no broad PII |
| Finance | `POST /api/v1/payments/record` | Record payment | Atomic ledger + receipt allocation, idempotency, reconciliation |
| Finance | `POST /api/v1/payments/{id}/reverse` | Reverse/correct payment | No hard delete, reason, approval policy, immutable linkage |
| Receipts | `POST /api/v1/receipts/issue`, `POST /api/v1/receipts/{id}/void` | Issue/void receipt | Transactional sequence, immutable snapshot, reason and lineage |
| Claims | `GET /api/v1/claims`, `POST /api/v1/claims/{id}/transition` | Claim workflow | State machine, authority, evidence, beneficiary privacy |
| Expenses | `GET /api/v1/expenses`, `POST /api/v1/expenses`, `POST /api/v1/expenses/{id}/transition` | Expense workflow | Scope, version, approval/payout controls, ledger transaction |
| Documents | `POST /api/v1/documents/upload-intent`, `GET /api/v1/documents/{id}/download` | Upload/download | Server-issued short-lived capability, metadata match, scope and legal hold |
| Notifications | `POST /api/v1/notifications`, `GET /api/v1/notifications` | Enqueue/list | Outbox, recipient scope, dedupe, retry/dead-letter |
| Reports | `POST /api/v1/reports`, `GET /api/v1/reports/{id}` | Generate/retrieve export | Server-side filters, redaction, audit, expiring artifact |
| Admin | `GET /api/v1/admin/users`, `POST /api/v1/admin/users`, `PATCH /api/v1/admin/users/{id}` | Staff administration | Active Admin from `v67_profiles`, least privilege, audit |
| Audit | `GET /api/v1/audit-events` | Authorized audit inspection | Auditor/Admin capability, scoped metadata, immutable source |

Do not expose generic `POST /table`, arbitrary SQL, generic patch-by-table, or a browser-controlled `role`/scope endpoint.

## 6. Authorization contract

### 6.1 Staff identity and scope

1. Validate the Supabase access token at the trusted server boundary.
2. Resolve the Auth user and active `v67_profiles` row on the server.
3. Reject missing, inactive, revoked, malformed, or conflicting identity.
4. Derive effective capabilities from the approved role and permission override model; derive tambon/fund scope from trusted server records and approved delegation.
5. Re-check scope on every object and every command. A prior list response is not authorization for a later detail/download/write.
6. Use `v67_profiles` as the staff authority source for new integration. Do not silently fall back to legacy `staff-admin` app_metadata role claims.
7. Admin is fully capable of administering the system within the approved governance boundary; Admin does not bypass reason capture, audit, legal hold, transaction invariants, or required separation of duties.

### 6.2 Member self-service

Member portal requests must validate the dedicated member session, expiry, revocation and idle rules. The member ID is derived from the session, never trusted from a query/body parameter. A member cannot enumerate or request another member's records.

### 6.3 Role/capability baseline

This is a proposed capability model and must be reconciled against the organization's approved authority matrix before implementation.

| Role class | Allowed intent | Explicit limits |
|---|---|---|
| Admin | System configuration, user administration, scoped operational actions, all authorized reports | Cannot forge another actor, erase audit, bypass legal hold or required independent approval |
| Executive/authorized approver | Decisions within delegated fund/tambon and approval limits | Cannot self-approve or exceed delegated authority |
| Registrar | Member/application intake and permitted maintenance in assigned scope | Cannot approve own application or access unrelated financial/bank details |
| Reviewer | Review assigned records and submit recommendations | Cannot perform final approval unless separately authorized |
| Treasurer | Record/reconcile permitted receipts, payments and expenses in scope | Cannot grant roles or approve own payout where dual control applies |
| Auditor | Read authorized audit/report/evidence metadata | No operational mutation or evidence alteration |
| Member | Own profile and own permitted portal data | No other-member lookup or staff operations |

A role label alone never grants access. Capability + active identity + object scope + workflow state + purpose must all pass.

## 7. Application invariants

- Fund identity must be resolved from a trusted relational mapping; do not trust a browser-supplied `fund_id` or infer it from arbitrary JSON.
- Same-member/same-fund active application blocking must be enforced at the database transaction boundary, not by a preflight UI check alone.
- Cross-fund duplicate detection returns a warning and match references appropriate to the caller; it does not hard-block a permitted separate-fund application.
- The submit command rechecks duplicate status while holding the appropriate transaction/constraint protection so concurrent submissions cannot both pass.
- Welfare fund application submit/review/approve commands return `WORKFLOW_DISABLED` while the welfare fund remains collection-only.
- The exact field allowlist and form template must come from the approved original application form, not from synthetic UI fields.

The present observed schema has no top-level application `fund_id` and no same-fund active-application unique invariant. Therefore these commands cannot be enabled until a reviewed schema/mapping migration or equivalent safe relational invariant is designed and tested in non-production.

## 8. Financial transaction, receipt and idempotency contract

A successful payment/receipt command must commit as one atomic database transaction, or use a formally designed transactional command/outbox pattern with deterministic recovery. A sequence of independent browser requests is not acceptable.

Within the transaction:
1. Validate actor, scope, fund, amount, payment state and expected record version.
2. Reserve/check the idempotency key and canonical payload hash.
3. Lock the relevant sequence/ledger scope.
4. Allocate the receipt number under an approved sequence scope.
5. Insert the payment/donation ledger record and immutable receipt snapshot.
6. Append audit event and outbox event.
7. Commit all state together.

If the same idempotency key and same canonical payload are retried, return the original result. If the key is reused with a different payload, return `IDEMPOTENCY_CONFLICT`. If outcome is uncertain, reconcile by command ID before retrying.

Receipt numbering must not be reset until the organization approves sequence scope (group/fund/year), collision domain across `v67_payments` and `v70_donations`, historical reconciliation, void/reissue policy and migration/rollback plan. The existing unique constraint on payments does not guarantee uniqueness in donations.

Corrections use reversal/adjustment entries and preserve the original record; never silently edit or hard-delete issued financial history.

## 9. Document storage contract

- The browser never chooses an arbitrary bucket/object path or receives a service-role credential.
- Upload-intent command verifies identity, scope, purpose, allowed document type, size limit, ownership and expected parent record; server returns a short-lived, single-purpose upload capability.
- Finalize command verifies the uploaded object's actual metadata/checksum and binds it to a `v67_documents` row.
- Download command accepts document ID, not raw storage path; server verifies the metadata row, parent record scope, current authorization, purpose, version and legal hold before issuing a short-lived URL or streaming the object.
- Delete/replace is a lifecycle command with reason, version and audit. Legal-hold documents cannot be destructively changed.
- Storage object policy must independently enforce the same ownership/scope invariant; metadata-table RLS alone is insufficient.
- Define MIME allowlist, maximum size, malware scanning/quarantine, retention, versioning and orphan cleanup before production use.

## 10. Notifications, reports and audit

- Notifications are queued through a durable outbox. Recipient membership/scope is verified server-side at enqueue and delivery time.
- Use a deterministic deduplication key and bounded retry policy; poison messages move to a dead-letter state with operator review.
- Reports are generated server-side from scoped queries. Export filters are validated, sensitive columns are omitted/masked, and the export request/result is audited. Generated artifacts are private and expire according to retention policy.
- Audit events include actor, action, target, scope, reason, request/command ID, timestamp, before/after version references and evidence references where appropriate. Do not store raw secrets or unnecessary PII in audit payloads.
- Audit append failure blocks the protected mutation; audit history is not editable/deletable through application APIs.

## 11. Pagination, filtering and concurrency

- Use cursor/keyset pagination with a stable sort key and deterministic tie-breaker; cap page size (proposed default 50, hard maximum 200).
- Allowlist filter/sort fields per route. Reject arbitrary column names, SQL fragments, unbounded search, or client-provided raw PostgREST expressions.
- Return `next_cursor`, `has_more`, and an as-of/snapshot marker where meaningful.
- Every mutable DTO carries `record_version` or equivalent `updated_at` concurrency token. Commands must send `expected_version`; stale writes return `VERSION_CONFLICT`.
- Search and duplicate-check responses are advisory snapshots. The final write command repeats all critical validations under transaction/lock.

## 12. Required implementation gates

Do not connect Rebuild V1 to real data until all gates pass in an isolated non-production environment:

1. Approve original form fields/template versions and trusted application-to-fund mapping.
2. Design and test same-fund active-application concurrency invariant and cross-fund warning behavior.
3. Implement narrow DTOs; prove raw `applicant_data`, national-ID material, broad DOB/address/phone and beneficiary bank data are not exposed by default.
4. Implement server-derived staff/member identity and per-object fund/tambon scope.
5. Reconcile role/capability and separation-of-duties authority matrix, including Admin boundaries.
6. Implement atomic payment/receipt/expense commands, idempotency and reconciliation recovery.
7. Implement scoped Storage object authorization, upload validation, malware/retention and legal-hold controls.
8. Implement durable notification outbox and scoped report/export.
9. Prove audit append is atomic with protected mutations and immutable to application roles.
10. Run negative authorization, concurrency, failure-injection, backup/restore and UAT tests with synthetic data.
11. Obtain explicit user approval for a separately scoped staging integration. Production migration, Preview, Merge and Deploy require their own explicit approval.

## 13. Known blockers carried forward

- Existing `v67_applications` lacks a first-class fund ID and same-fund active-application unique invariant.
- Existing Production UI reads broad member PII and raw application JSON into the browser; this must not be copied.
- Existing `docs` object policies do not visibly enforce matching document-row scope.
- Existing V70 sync ledger and business write are separate requests, not one atomic transaction.
- Receipt uniqueness differs between `v67_payments` and `v70_donations`.
- Legacy `staff-admin` and current `v67-user-admin` use different role authority sources.
- Rebuild V1 has no live backend integration and must remain clearly marked Sandbox.

## 14. Verification boundary

This document is a proposed contract based on read-only source/schema discovery. No API endpoint, RPC, database constraint, policy, Edge Function, storage rule, migration, or UI connection was implemented by creating this document. No member-level data or secrets were accessed. No Production write, Preview, Merge or Deploy was performed.
