# Data Correction Approval Workflow Contract

## Purpose
Route proposed corrections through a controlled, reviewable workflow. This contract does not authorize direct edits from the Sandbox UI. Current fixtures are synthetic and browser-only.

## Proposal record
Each proposal must include: immutable proposal ID; target domain and record ID; fund/tambon scope; field key; masked before/after values or secure references; source evidence references; reason; proposer identity; target record version; created timestamp; and current state. Never place full national ID, credentials, or unnecessary sensitive values in queue summaries or logs.

## State machine
- `draft` → `submitted` by the proposer.
- `submitted` → `needs_evidence` or `reviewed` by an in-scope reviewer.
- `reviewed` → `approved` or `rejected` by an authorized approver.
- `approved` → `applied` only after the owning domain service validates the target version and commits the correction.
- `draft` may be withdrawn by its proposer; submitted proposals may be withdrawn only under an explicit policy and with an audit event.
- Rejected proposals are terminal; a materially changed request requires a new proposal linked to the prior ID.

## Separation of duties and authorization
- Proposer cannot review or approve their own proposal.
- Reviewer may request evidence, confirm or challenge the proposal, and record a reason; reviewer cannot approve.
- Approver must have the correction-approval capability for the exact fund/tambon scope.
- Admin may act across scopes, but must still provide a reason and cannot bypass version checks, evidence requirements, or audit controls.
- Members have no access to staff correction queues; self-service corrections, if later supported, require a separate workflow.
- Backend derives actor and scope from trusted identity and role assignments. Client-supplied role, fund, tambon, or actor fields are never authoritative.
- Welfare fund remains collection-only. Corrections to collection records use finance domain controls and cannot create application or membership workflows.

## Review and apply safeguards
1. Validate field allowlist and owning domain; reject unknown or immutable fields.
2. Require a reason and evidence reference for material changes; define field-specific evidence policy.
3. Mask sensitive values in lists; reveal only minimum necessary detail to authorized reviewers.
4. Check target record version at approval and again atomically at apply. If stale, stop and request a new review against current values.
5. Apply only through the owning domain service/transaction, not by generic table update.
6. Use idempotency key per proposal so retries cannot apply twice.
7. Never silently overwrite. Preserve before/after provenance and link any reversal as a compensating event.
8. Append audit events for submission, reviewer decision, approval/rejection, withdrawal, conflict, apply, and reversal. Audit records are append-only and include actor, timestamp, scope, proposal ID, reason, evidence references, target version, and before/after references.
9. A failed apply leaves the source unchanged and proposal state visibly failed/needs re-review; never mark applied optimistically.
10. Enforce same-fund and cross-fund business rules through their owning services; correction workflow cannot bypass duplicate-application policy.

## Operational states and visibility
Distinguish submitted, needs evidence, reviewed, approved, rejected, applied, stale/conflict, and withdrawn. Reports must not count approved as applied. Queue filters are presentation only; server authorization is mandatory.

## Acceptance gate
Before production use: approve field allowlists and evidence rules; implement server-side RBAC and scope checks; implement optimistic concurrency and idempotency; use append-only audit storage; test separation of duties and fund isolation; validate privacy masking; and obtain explicit approval for a separate non-production integration. No Production connection is implied by this contract.
