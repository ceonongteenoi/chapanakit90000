# V103.02 — Comprehensive System Architecture and Module Contracts

Status: design proposal for review. This document translates the selected Direction C (comprehensive and detailed) into module boundaries and operational contracts. It is not an implementation approval.

## 1. Product principle

Direction C means comprehensive capability with controlled complexity:
- The system supports the full operational lifecycle.
- Each user sees only the tasks and records allowed by their role and assigned scope.
- Admin retains full administrative capability, with sensitive cross-scope actions reason-bearing and audited.
- The welfare fund at Lat Bua Khao remains collection-only until the owner approves a separate application workflow.
- Existing application headings and approved original form content remain authoritative. V98 is a layout and typography reference only.
- Real member and financial data must never be replaced with demo or synthetic content in Production.

## 2. Application navigation model

The top-level navigation may remain five operational areas, with detailed sub-pages inside each area:

1. Members
   - Member directory and advanced search
   - Application intake and eligibility review
   - Member profile, status, history, and linked funds
   - Duplicate checks and identity verification
   - Member self-service eligibility lookup (separate public-safe boundary)
2. Finance
   - Receive payment and record collection
   - Payment ledger and member account history
   - Receipt register and reprint
   - Payment proof review
   - Reconciliation, void/refund workflow, and audit history
3. Funds
   - Fund registry and fund-specific rules
   - Enrollment periods and age/eligibility settings
   - Fund membership and cross-fund warnings
   - Welfare collection-only operations
4. Reports
   - Operational dashboards
   - Finance and receipt reports
   - Member and fund reports
   - Audit and exception reports
   - Admin Intelligence Center (real data only; clearly label unavailable metrics)
5. System
   - Users, roles, capabilities, and scope assignments
   - Four-tambon and fund configuration
   - Application and receipt templates
   - LINE notification configuration
   - Audit log, system health, backup/restore procedures

Navigation visibility is a usability feature, not an authorization control. Every server operation must independently authorize the caller.

## 3. Domain boundaries

| Domain | Owns | Must not own |
|---|---|---|
| Identity and access | Auth identity, active staff profile, role, capability, scope | Member eligibility or payment balances |
| Member registry | Person identity, membership status, application history | Receipt sequence or proof object lifecycle |
| Fund registry | Fund identity, rules, enrollment periods, tambon applicability | User role authority |
| Enrollment | Application, review, approval, rejection, duplicate checks | Payment proof file storage |
| Finance | Payment transaction, allocation, balance, void/refund | Authentication or UI role claims |
| Receipt | Human-readable receipt number, immutable print snapshot, reprint history | Payment primary key |
| Evidence | Proof asset, per-payment association, versions, quarantine, authorized reads | Payment amount or eligibility decisions |
| Reporting | Read models, filters, exports, reconciliations | Direct mutation of operational records |
| Notifications | Outbound message jobs, delivery attempts, templates | Authorization decisions or source-of-truth data |

A domain may be represented by multiple tables or services. Do not create new Production tables until the current schema and legacy behavior are mapped and reviewed.

## 4. Core entity relationships (conceptual only)

- Person may have multiple membership/enrollment records where business rules permit.
- Enrollment belongs to one fund and has a defined application lifecycle.
- Fund may apply to one or more tambons according to approved configuration.
- Payment belongs to a member/account context and has explicit fund allocation.
- Receipt is linked to a payment or an approved grouped collection document; the exact relationship must be verified against current real receipt workflows.
- Proof asset is distinct from its association to one or more payments.
- User identity maps to an active staff profile; roles grant capabilities and scope assignments constrain records.
- Audit events record actor, action, target, timestamp, reason, and outcome without copying sensitive document contents.

These are conceptual relationships, not a proposed SQL schema. Existing source tables and compatibility adapters must be mapped before schema design.

## 5. Authorization contract

Authorization must be server-enforced and evaluated using:
1. Authenticated identity.
2. Active staff/member profile resolved from trusted server-side data.
3. Explicit capability for the requested operation.
4. Fund and tambon scope derived from trusted relationships.
5. Record state and lifecycle restrictions.
6. Reason and audit requirements for sensitive actions.

Never trust client-supplied role, member ID, fund ID, tambon ID, storage path, or permission booleans as authority.

### Role model — proposal, not a final grant matrix

| Role family | Typical operational scope | Default boundary |
|---|---|---|
| Admin | All funds and tambons | Full administration; sensitive cross-scope actions require reason and audit |
| Treasurer | Assigned fund/tambon scope | Finance operations explicitly granted; no implied system administration |
| Collector | Assigned collection scope | Record collections and first proof attachment only if separately approved |
| Registrar | Assigned application scope | Member intake and application processing; no proof access by default |
| Reviewer / oversight | Assigned review scope | Read-only reports and evidence only where explicitly approved |
| Member | Own verified membership records | No payment-proof access in initial release unless separately approved |

This table describes role families, not a grant of access. The final capability matrix must enumerate read, create, update, approve, void, refund, export, upload, replace, quarantine, restore, and administer separately.

## 6. Workflow contracts

### 6.1 Member application
1. Select the relevant fund.
2. Load the approved version of that fund's application form and rules.
3. Validate required fields, identity format, age, enrollment period, and eligibility.
4. Check duplicates within the same fund (block) and across other funds (warn only, per current owner instruction).
5. Save as pending review; record the source and actor.
6. Reviewer approves/rejects with reason and audit history.
7. On approval, update membership state and invoke only explicitly approved downstream finance actions.

Welfare fund remains collection-only; do not expose an application path for it yet.

### 6.2 Payment collection
1. Resolve member, fund, tambon, and outstanding obligation from trusted server-side records.
2. Show a review summary before committing.
3. Allocate the payment using an atomic server-side operation.
4. Generate the receipt number using the approved series and scope.
5. Attach proof only through the authorized evidence service.
6. Return a durable transaction result and printable receipt snapshot.
7. Reconcile retries using actor-bound idempotency; never create duplicate payments or receipts on retry.

Do not implement normalized writes until receipt numbering, legacy crosswalk, and proof authorization decisions are resolved and disposable-environment tests pass.

### 6.3 Correction, void, and refund
- Never silently overwrite a financial transaction.
- Require a dedicated capability and reason.
- Preserve the original record and append a compensating or state-transition record according to approved accounting rules.
- Keep receipt history and evidence associations auditable.
- A void/refund of one payment must not delete a shared proof asset used by another payment.

### 6.4 Public/member eligibility lookup
- Use a separate minimal response boundary.
- Do not expose full member records, payment history, ID-card values, staff notes, or proof documents.
- Rate-limit and monitor lookup attempts.
- Use a verified identity flow; birth year or a short code alone must not be assumed sufficient without a security review.

### 6.5 Reporting and Admin Intelligence Center
- Reports read from approved, consistent data sources.
- Show as-of timestamps, filters, scope, and data completeness.
- Distinguish zero from unavailable or not-yet-integrated data.
- Never fabricate missing values or blend synthetic test fixtures with Production metrics.
- Exports require explicit capability and scope checks and must be audited.

## 7. Cross-cutting requirements

- Thai Buddhist Era date display with a consistent stored date/time convention.
- Thai ID-card number normalization and validation without unnecessary exposure.
- Original application wording and approved receipt formats preserved.
- Responsive mobile and desktop layouts with accessible labels, focus states, and readable forms.
- Server-side validation for all trusted business rules.
- Idempotency for payment and other retryable financial operations.
- Immutable audit trail for privileged and financial changes.
- Data minimization in logs, exports, and notifications.
- Backup and restore runbooks with periodic restore verification.
- LINE notifications are queued and retryable; message delivery must not determine whether a financial transaction commits.
- OCR output is a suggestion requiring human verification before saving.

## 8. Delivery slices and acceptance gates

| Slice | Deliverable | Minimum acceptance |
|---|---|---|
| A — Baseline map | Current schema, UI routes, permissions, legacy data flows | Evidence-backed inventory; unknowns labelled |
| B — Access model | Capability and scope matrix | Positive and negative tests for every role family |
| C — Member/fund | Enrollment and fund rule contracts | Same-fund duplicate blocked; cross-fund duplicate warns |
| D — Finance core | Payment, receipt, reconciliation contracts | Atomic/idempotent writes; historical receipt numbers preserved |
| E — Evidence | Proof lifecycle and storage boundary | Server authorization, byte validation, signed read, audit, concurrency |
| F — Reports | Operational reports and Admin Intelligence Center | Reconciled totals; no synthetic/placeholder data presented as real |
| G — Integrations | LINE, OCR, public lookup | Failure isolation, privacy, rate limits, human verification |
| H — UX and release | Responsive interface, accessibility, operator runbooks | Role-based walkthroughs and rollback evidence |

Each slice requires a reviewed implementation proposal and disposable-environment test evidence before any Production change is considered.

## 9. Unresolved dependencies

- BD-01 through BD-09 in V103.01 require owner review.
- Existing schema and all legacy write/read paths require a current inventory.
- Actual staff role assignments and fund/tambon scope data require verification.
- Application form versions and real receipt samples must be mapped to the current system.
- Cloudflare build-token ownership/configuration remains an external operational prerequisite; do not treat it as fixed until the owner replaces the invalid token and a build succeeds.
- No disposable Supabase environment has yet been verified for the payment-proof work described in V102.11.

## 10. Explicit non-authorization

This document changes no application code, database schema, SQL, migration, RLS, Storage, Edge Function, Auth, secrets, or Production data. It does not authorize Vercel Preview, deployment, merge, bulk data edits, receipt renumbering, or deletion of legacy records.
