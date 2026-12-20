# Audit Log and Activity History — Rebuild V1

**Status:** Design contract and Sandbox-only UI demonstration.
**Data:** Synthetic event fixtures only; no Production audit data is read or written.

## 1. Objectives

Provide traceability for sensitive and material operations across member registry, applications, payments, receipts, fund configuration, and user access. An audit event is evidence of an attempted or completed action; it is not a replacement for the underlying business record.

## 2. Event envelope

Every trusted server-side event should contain:
- `event_id`: unique immutable identifier.
- `occurred_at`: server-generated UTC timestamp.
- `actor_id` and `actor_role_snapshot`: authenticated actor reference and role at event time.
- `action`: stable action key (for example `member.updated`, `application.approved`, `payment.posted`, `receipt.voided`, `access.scope_changed`).
- `target_type` and `target_id`: internal reference to the affected record.
- `fund_scope` and `tambon_scope`: effective scope at the time of the action.
- `outcome`: success, denied, failed, or pending_review.
- `reason`: required for privileged actions, reversals, corrections, approvals, and access changes.
- `request_id` / `correlation_id`: link related service events and idempotent requests.
- `change_summary`: minimized before/after diff with sensitive values redacted.

## 3. Event coverage

| Domain | Representative actions | Required controls |
|---|---|---|
| Member | created, updated, status_changed, merged/correction_requested | Record changed fields; mask identity values |
| Application | submitted, reviewed, returned, approved, rejected, withdrawn | Capture transition, actor, reason, and state version |
| Payment | initiated, posted, reversed, reconciliation_adjusted | Never erase posted financial history; link reversals |
| Receipt | issued, voided, reissued, print_requested | Preserve sequence and link void/reissue chain |
| Access | invitation_created, role_changed, scope_changed, suspended, reactivated | Record before/after role and scope, reason, actor |
| Security | authorization_denied, sensitive_read (where policy requires) | Avoid recording secret or raw personal data |

## 4. Integrity and privacy

- Audit events are append-only. Ordinary application roles cannot update or delete them.
- Use database constraints/privileged service boundaries to prevent event tampering.
- Write business changes and corresponding audit events atomically where feasible; otherwise use a durable outbox and reconciliation process.
- Store internal references rather than full personal data. Never log passwords, access tokens, session cookies, full national IDs, full birth dates, raw applicant payloads, or private document URLs.
- Restrict audit search and detail access by capability and fund/tambon scope; redact sensitive diffs by default.
- Record denied actions without exposing protected record details to the caller.
- Define retention, export, and legal hold rules before production use.

## 5. Search and reporting

The proposed interface supports filtering by event category, outcome, actor, target reference, and free-text terms. Production queries must be paginated, time-bounded by default, scope-filtered server-side, and protected against broad unrestricted export. Summary counts must be computed from the same authorized result set as the event list.

## 6. Sandbox limitation

The current UI contains six synthetic event fixtures and a browser-memory event appended when a demo access assignment is changed. Filtering and detail display are local only. It is not an immutable audit store, does not prove actor identity, and must not be used as evidence of real activity.

## 7. Acceptance tests

| ID | Scenario | Expected result |
|---|---|---|
| AUD-01 | Member record is updated | Event records actor, target, changed-field summary, scope, timestamp, and reason where required |
| AUD-02 | Application is approved or returned | Event records prior/new state, approver/reviewer, and reason |
| AUD-03 | Payment is posted then reversed | Both events remain; reversal links to original payment |
| AUD-04 | Receipt is voided and reissued | Original number remains voided; replacement links to original and reason |
| AUD-05 | User role or scope changes | Before/after assignment and approving actor are recorded |
| AUD-06 | Authorization is denied | Denial event is recorded without disclosing protected fields |
| AUD-07 | User searches outside assigned scope | Backend filters or denies; client filters are not trusted |
| AUD-08 | Client submits a forged actor or timestamp | Server replaces these with authenticated identity and server time |
| AUD-09 | Audit payload contains secrets or full national ID | Validation/redaction prevents sensitive value from being stored |
| AUD-10 | Audit event update/delete is attempted by ordinary role | Database/service denies mutation |
| AUD-11 | Business transaction succeeds but event write fails | Atomic transaction rolls back or durable outbox guarantees later event delivery |
| AUD-12 | Large audit search/export is requested | Enforce pagination, time bounds, scope checks, and export authorization |

## 8. Production gate

Before connecting real data, verify append-only integrity, transaction/outbox behavior, access control and redaction, retention policy, pagination/export safeguards, monitoring, and backup/restore. The owner must approve the event taxonomy and retention policy. No Production schema or data is changed by this document.
