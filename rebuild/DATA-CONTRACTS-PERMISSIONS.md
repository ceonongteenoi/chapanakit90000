# Parallel Rebuild V1 — Data Contracts and Permission Matrix

**Status:** design contract, not a database migration. All examples are synthetic.
**Security principle:** deny by default; UI visibility is not authorization.

## 1. Data contract boundaries

| Domain | Primary record | Sensitive fields | List projection | Detail projection |
|---|---|---|---|---|
| Members | Member | National ID, birth date, contact, address | Internal ID, masked display name, tambon, status, fund badges | Minimum required identity/contact fields for authorized purpose |
| Applications | Application | Applicant identity payload, attachments, beneficiary data | Application ID, date, fund, tambon, status | Approved form fields and authorized document references |
| Funds | Fund | Usually configuration; financial rules are controlled | Name, purpose, active state | Eligibility, period, fee and scope configuration |
| Payments | Payment | Payer identity, account references | Receipt ref, fund, date, amount, status | Allocation and reconciliation evidence |
| Receipts | Receipt | Member details and payment details | Receipt number, fund, date, amount, state | Issued snapshot, void/reissue history |
| Claims | Claim | Beneficiary identity and supporting documents | Claim ref, fund, tambon, state | Evidence and decision data by capability |
| Audit | Audit event | Actor and potentially sensitive target references | Timestamp, actor role, action, target type | Redacted before/after diff when authorized |

Never return national ID, full birth date, full address, raw applicant JSON, or document URLs in broad list endpoints.

## 2. Permission dimensions

Every permission decision evaluates:
- actor identity and active account status
- capability (verb + resource)
- tambon scope
- fund scope
- record ownership/assignment where relevant
- field sensitivity
- record state and allowed transition
- separation-of-duty constraints

An Admin can administer all configured scopes, but privileged actions remain explicit and audited. Administrative visibility does not bypass validation, transaction integrity, or audit requirements.

## 3. Provisional capability matrix

| Capability | Admin | Registrar | Reviewer | Approver | Treasurer | Auditor | Member |
|---|---:|---:|---:|---:|---:|---:|---:|
| View member list | All scopes | Assigned | Assigned | Assigned | Minimum | Read scope | Own only |
| View sensitive member detail | Explicit | Purpose-bound | Purpose-bound | Purpose-bound | No by default | Redacted | Own only |
| Create/update member | All scopes | Assigned | No | No | No | No | Request only |
| Submit application | All scopes | Assigned | No | No | No | No | Own only |
| Review application | All scopes | No | Assigned | Assigned | No | Read scope | Own status |
| Approve/reject | Explicit | No | No | Assigned | No | No | No |
| Record payment | Explicit | No | No | No | Assigned | No | No |
| Void/reissue receipt | Explicit | No | No | No | Assigned + reason | Read scope | No |
| Manage funds/config | All scopes | No | No | No | No | Read scope | No |
| Manage users/roles | All scopes | No | No | No | No | Read scope | No |
| View audit | All scopes | Own actions | Assigned scope | Assigned scope | Finance scope | Assigned read scope | Own events only |

This matrix is a starting proposal. Do not implement grants until the organization confirms real job titles, approval delegation, and tambon/fund assignments.

## 4. Application duplicate policy

- Same person + same fund + overlapping active application: block submission and show the existing application reference to an authorized operator.
- Same person + different fund: warning only; allow continuation if that fund's own rules permit.
- Identity matching must use a protected server-side matching service. Never expose raw national ID in browser logs or list DTOs.
- Concurrent submissions must be serialized or protected by a database uniqueness strategy that reflects the business rule.
- Welfare fund remains collection-only; application submission is denied until policy is explicitly changed.

## 5. State transitions

Application: draft → submitted → under_review → returned_for_correction / approved / rejected → withdrawn (where policy allows).

Every transition must validate the current state and actor capability server-side. Store an immutable event with actor, timestamp, reason, and correlation/idempotency key.

Payment: pending → posted → reversed (with reason and linked reversal). Never delete or overwrite a posted payment.

Receipt: issued → voided → reissued (new receipt number, linked to original, reason required). Never reuse a voided receipt number.

## 6. Required security and reliability tests

- Cross-tambon read and write denial.
- Cross-fund scope denial.
- Member cannot read another member's sensitive details.
- Reviewer cannot approve unless separately assigned approval capability.
- Treasurer cannot change member eligibility or approve applications.
- Admin actions create audit events.
- Duplicate same-fund concurrent submission yields one accepted application.
- Cross-fund duplicate produces warning and is not blocked solely by cross-fund match.
- Welfare application command is denied while collection-only.
- Payment posting and receipt sequence allocation are atomic.
- Idempotent retries do not duplicate payments or receipts.
- Denied, failed, or partially loaded datasets never render as zero/empty success.

## 7. Acceptance gate

No production connection or real-data migration until:
1. The business owner signs off on field definitions and permission matrix.
2. A separate non-production backend is verified.
3. RLS and server-side command tests pass using synthetic accounts.
4. Audit and rollback tests pass.
5. A privacy-preserving reconciliation plan is approved.

## 8. Sandbox permission simulator

The UI includes a non-persistent permission simulator for the following capabilities: member.read, member.write, application.submit, application.review, application.approve, payment.record, receipt.manage, fund.manage, role.manage, and audit.read.

Provisional role grants:
- Admin: all listed capabilities and all fund/tambon scopes. Sensitive actions still require reason, actor attribution, and immutable audit events.
- Registrar: member.read, member.write, application.submit.
- Reviewer: member.read, application.review.
- Approver: member.read, application.review, application.approve.
- Treasurer: member.read, payment.record, receipt.manage.
- Auditor: member.read, application.review, audit.read (read-only intent; confirm whether review visibility should be narrower).
- Member: member.read and application.submit, limited to own records only.

These are demonstration defaults, not approved production grants. Assigned fund/tambon scopes must be stored and checked server-side for non-Admin roles. The client simulator cannot grant access. Welfare fund remains collection-only; application submit/review/approve commands must be denied for that fund until policy is formally changed.

## 9. Admin control principle

Admin is intended to have all system capabilities, consistent with the owner's requirement that Admin can perform all system tasks. This does not mean silent bypass: privileged changes, approvals, financial corrections, role changes, and receipt void/reissue must retain reason, actor, timestamp, scope, and audit trail. Production implementation must enforce this in trusted server-side code and database policies.


## 10. API integration baseline

- API route examples in the Sandbox are proposals only; confirm the existing production routes, schema, migrations, and authentication model before implementation.
- Use versioned contracts, server-side schema validation, stable error codes, request/correlation IDs, pagination rules, and documented retry semantics.
- Derive actor identity and role/capability/fund/tambon scope from trusted server-side authentication and authorization data. Never trust client-supplied actor or scope values.
- Require idempotency keys for non-repeatable writes, optimistic concurrency/version checks for mutable records, and database transactions for financial operations.
- Preserve the same-fund duplicate blocking and cross-fund warning rule. Keep welfare application submit/review/approve commands disabled while the welfare fund is collection-only.
- Enforce separation of duties, authority matrix, evidence/source version revalidation, and immutable audit for Governance decisions.
- Use a transactional outbox and durable queue for notifications; validate recipient scope and distinguish queued, sent, delivered, failed, and acknowledged states.
- Do not perform schema changes, destructive migrations, data seeding, bulk updates, or Production writes without an explicit approved migration plan and owner authorization.


## 11. Existing Supabase Backend Integration Baseline

The live Supabase inventory observed on 2026-12-20 is the canonical discovery baseline for the parallel rebuild. The project is PostgreSQL 17.12, with 25 public tables observed and RLS enabled on each in the table inventory. Existing migration history includes V67 core schema, V70 scope/sync work and subsequent V100/V101 hardening through 2026-12-18.

- Reuse existing V67/V70 tables and functions; do not create duplicate member/fund/application/payment/claim/expense/document/audit/outbox structures without a documented gap and approved migration.
- Resolve actor, active status, role, capability, member identity and fund/tambon scope from trusted server-side data. Browser payloads cannot grant authority.
- Preserve the existing hash-linked `v67_audit_events` history and append correction events; never reset or rewrite audit history.
- Treat `v67_payments` and `v70_donations` as separate existing models until an explicit reconciliation proves their intended relationship. Do not reset receipt sequences until the numbering scope is approved.
- Keep welfare collection-only; do not activate application lifecycle commands.
- Treat the member-portal and admin-users functions as custom-auth boundaries because platform JWT verification is disabled for them; retain their explicit token validation and add negative tests before any protocol change.
- Security Advisor findings (callable SECURITY DEFINER correction function, disabled leaked-password protection, and backup-schema RLS/no-policy notices) require reviewed remediation decisions; they do not authorize automatic Production changes.
- All implementation, migration, data import and security-setting changes must first be rehearsed in a separate non-production environment with synthetic data and explicit approval.


## 12. Production V100 to Rebuild V1 Mapping Constraints

- Rebuild V1 is currently synthetic browser-memory UI and is not connected to Supabase.
- Production V100's V67 adapter reads normalized V67/V70 data, but its application projection currently selects raw `applicant_data` JSONB and member personal fields into the browser. This is not an approved privacy-minimized DTO; do not copy it to Rebuild.
- `v67_applications` has no top-level fund_id and no same-member/same-fund active-application uniqueness guard in the observed indexes. Application fund identity and duplicate policy require a trusted server-side mapping and concurrency-safe enforcement.
- The `docs` bucket is private, but its Storage object policies are role-based and do not visibly verify a matching `v67_documents` metadata row and member/application/claim scope. Storage access must be secured independently from metadata access.
- V70 sync records idempotency in `v70_sync_operations`, but ledger and domain writes are separate requests. Treat uncertain ledger-finalization responses as an unresolved command state; inspect the existing operation key before retry.
- `v67_payments.receipt_no` has a unique index; `v70_donations.receipt_no` does not have a matching unique index in the observed index inventory. Do not assume a cross-source receipt-number guarantee.
- Use `v67_profiles` as the approved staff role source. Do not use the legacy `staff-admin` app_metadata authority path for new integration until the two paths are reconciled.


## 13. Server-side API contract requirements

The proposed trusted API boundary is specified in `SERVER-SIDE-API-CONTRACT.md`. Key requirements:
- Derive staff identity/role from the validated Supabase session and active `v67_profiles`; derive member identity from the dedicated member-portal session.
- Use minimal list/detail DTOs; never return raw `applicant_data` JSONB in list responses or expose broad PII by default.
- Treat route names as proposed, not live; no generic browser table-write or arbitrary SQL endpoint.
- Enforce fund/tambon/object scope on every request; browser-supplied actor, role and scope are non-authoritative.
- Enforce same-fund duplicate application invariants at a concurrency-safe transaction boundary; cross-fund matches warn only; welfare application commands remain disabled while collection-only.
- Commit financial ledger, receipt snapshot, idempotency result, audit and outbox atomically; uncertain outcomes require reconciliation before retry.
- Authorize Storage object access against matching document metadata, parent scope, purpose, version and legal hold.
- Keep Rebuild V1 synthetic until all non-production security, transaction, backup/restore and UAT gates pass and separate approval is granted.


## 14. API-to-database traceability

The route-to-table and route-to-Edge-Function mapping, RLS checkpoints, proposed command boundaries and P0/P1 blockers are maintained in `API-TO-DATABASE-IMPLEMENTATION-MATRIX.md`. Existing objects/functions are not presumed safe or equivalent to a proposed route; each requires source, scope and negative-test verification before use.
