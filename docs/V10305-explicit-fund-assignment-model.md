# V103.05 — Explicit Fund Assignment Model Proposal

Status: architecture proposal for owner review. This document defines a candidate authorization source; it is not an approved schema, migration, permission grant, or statement of deployed Production behavior.

## 1. Objective and non-negotiable rules

V103.04 found that the reviewed staff profile model has one nullable `tambon_id`, while funds independently have a tambon and may be central. There is no reviewed profile-to-fund assignment relation. Tambon equality therefore cannot authorize access to every fund in that tambon.

This proposal introduces an explicit, auditable staff-to-fund assignment as a separate authorization dimension.

Governing rules:

1. **Admin retains full authority across every fund and tambon**, consistent with the owner's requirement. Sensitive cross-scope actions still require a reason and immutable audit event.
2. **Non-Admin access requires both an operation capability and an explicit active assignment to the exact fund.** A role, matching tambon, membership in another fund, or possession of a record ID is not a substitute.
3. Fund assignment does not itself grant a capability. It only narrows the resources on which an already-granted capability may operate.
4. Tambon scope and fund scope are separate checks. A matching tambon is necessary where the operation requires it, but never sufficient to imply fund assignment.
5. Deny by default for missing, ambiguous, inactive, expired, conflicting, or unverifiable assignment data.
6. A multi-fund operation must authorize each allocation independently and atomically.
7. This proposal does not enable welfare-fund applications. The Lat Bua Khao welfare fund remains collection-only until separately approved.
8. No Production role, assignment, data, schema, RLS, Storage, Auth, or runtime behavior changes are authorized by this document.

## 2. Recommended conceptual model

Use a dedicated staff-fund assignment relation (conceptual name: `staff_fund_assignments`) rather than overloading `v67_profiles.tambon_id` or encoding fund IDs inside role metadata.

Each assignment should represent one staff identity, one exact fund, and a bounded validity period.

| Attribute | Purpose | Required behavior |
|---|---|---|
| Assignment identity | Immutable identity for the grant | Stable ID; never reuse after revocation |
| Staff profile identity | Who receives the assignment | Resolve from trusted authenticated staff profile |
| Fund identity | Exact fund granted | Required; no wildcard or implicit same-tambon expansion |
| Assignment status | Active, suspended, revoked, or expired | Only active and in-date grants authorize |
| Effective-from | Start of authority | Server time must be on/after this instant |
| Effective-to | Optional end of authority | Exclusive end boundary; null means no scheduled end |
| Granted role context | Role family under which the assignment was issued | Must remain compatible with the actor's current role |
| Grant metadata | Who granted it, when, and why | Admin-only mutation with audit |
| Revocation metadata | Who revoked it, when, and why | Preserve history; do not delete row |
| Version / concurrency token | Prevent stale concurrent edits | Updates use optimistic concurrency or equivalent |
| Notes / reason | Explain business purpose | Required for grant, suspension, and revocation |

The relation is a candidate logical model only. Exact column names, constraints, foreign keys, and indexes must be designed after a current schema inventory and approved disposable-environment prototype. Do not create SQL from this document alone.

### 2.1 Cardinality

- One staff member may hold assignments to multiple funds.
- One fund may be assigned to multiple staff members.
- A staff member may have no fund assignment; non-Admin fund-sensitive access is then denied.
- One staff member should have at most one effective active assignment for the same fund at a given instant unless a documented business need requires multiple assignment sources. Avoid duplicate active grants.
- Assignment to Fund A never implies assignment to Fund B, even when both funds belong to the same tambon.

### 2.2 Role compatibility

Assignments and capabilities are independent:

- Treasurer: may be assigned one or more funds, but may perform only approved Treasurer capabilities in those funds.
- Collector: may be assigned specific collection funds; this does not imply proof-read, proof-replace, refund, export, or administrative capabilities.
- Registrar: may be assigned application funds only if the application workflow is approved for that fund; welfare-fund application remains disabled.
- Auditor: may receive explicit review scope, with read-only capabilities separately approved.
- Executive: exact reporting scope and field projection remain subject to the owner decision register.
- Member: must not use staff-fund assignments; member access resolves through the separate member-portal identity boundary.
- Reviewer: is not an established repository role. Do not create or assign it until the owner confirms whether it is an Auditor alias or a distinct role.
- Admin: bypasses ordinary assignment requirements through a privileged server-side path, while preserving reason and audit controls for sensitive cross-scope actions.

A role change must trigger a compatibility re-evaluation. An assignment created for a former role must not silently grant capabilities under a new role.

## 3. Tambon and fund relationship rules

The authorization evaluator should derive the resource's canonical fund and tambon from trusted server-side records, then apply the following:

1. Confirm the actor is authenticated and the staff profile is active.
2. Confirm the actor's current role and exact operation capability.
3. Resolve the target record's canonical fund, including parent relationships where the target is a payment, receipt, document, or proof association.
4. Require an active assignment for that exact fund.
5. Apply any additional tambon restriction required by the operation.
6. Check lifecycle state, reason requirements, and audit requirements.
7. Deny if any required relationship is missing or contradictory.

A staff member assigned to a fund in Tambon A must not gain access to a different fund in Tambon A. A staff member assigned to a fund in Tambon A must not gain access to a fund in Tambon B. A central fund must be assigned explicitly; neither `is_central` nor a null tambon grants access.

## 4. Central funds, null fund IDs, and legacy records

### 4.1 Central funds

- Central funds are first-class fund identities and require explicit assignment for non-Admin staff.
- A central fund assignment is not inherited from any local tambon assignment.
- Cross-tambon operational authority for a central fund must be explicitly included in the assignment's approved scope and capability model.
- Admin retains all-fund access, with reason and audit for sensitive cross-scope actions.

### 4.2 Null `fund_id`

For non-Admin actors, a record with null or unresolved `fund_id` must be denied for fund-sensitive reads, writes, evidence access, and exports. Do not infer a fund from the member's current enrollment, receipt prefix, tambon, amount, date, or UI selection.

Legacy null-fund records require a separate reconciliation queue:
- preserve the original record and identifiers;
- classify as unresolved until an authorized, evidence-based mapping is approved;
- record the mapping decision, reviewer, reason, and source evidence;
- do not silently backfill Production data;
- allow Admin investigation through a privileged, reason-bearing, audited path;
- do not let unresolved records enter fund totals as though their fund were known.

### 4.3 Historical records

A record retains its original fund attribution and audit history even when an assignment expires or is revoked. Revocation must not rewrite the record's fund, erase its audit events, or delete proof associations.

A former assignee does not retain ordinary access merely because they once handled the record. Historical access should follow current capability and current assignment, or a separately approved read-only audit assignment. Admin may investigate across scope with reason and audit. Any exception for former staff must be time-limited, purpose-bound, and separately approved.

## 5. Assignment lifecycle and history

Recommended lifecycle:

1. **Draft:** Admin prepares the proposed staff/fund grant; it has no authority.
2. **Active:** Admin confirms the staff identity, exact fund, compatible role, effective dates, and reason.
3. **Suspended:** Temporarily denies access without destroying the grant history.
4. **Revoked:** Permanently ends the grant; immutable history remains.
5. **Expired:** Effective-to boundary has passed; authorization denies automatically.

Controls:

- Grant, edit, suspend, reactivate, and revoke are Admin-only operations.
- Every change records actor, timestamp, before/after values, reason, target staff, target fund, and outcome.
- Backdating or future dating requires explicit reason and audit; backdated grants must not retroactively authorize actions already performed.
- Assignment history is append-only from an audit perspective. Corrections should be compensating events, not silent rewrites.
- A stale session must not preserve access after suspension, revocation, role downgrade, or expiry. Server authorization must re-check current assignment state.
- Assignment updates must be concurrency-safe so two Admins cannot unknowingly overwrite one another's changes.

## 6. Authorization coverage by operation

The assignment check must be applied consistently to every path that touches fund-owned information. The list below is a coverage contract, not a permission grant.

| Resource / operation | Required fund resolution | Non-Admin rule |
|---|---|---|
| Member fund link / enrollment read | Exact enrollment fund | Capability + active exact-fund assignment; own-member portal is separate |
| Application create/read/update/review | Fund from application | Capability + exact assignment + application lifecycle; Registrar reads use minimized DTO |
| Payment create | Every requested allocation | Capability + active assignment for every allocation before commit |
| Payment read | Payment's canonical fund | Capability + exact assignment |
| Payment update/correction | Payment's canonical fund | Dedicated capability + exact assignment + reason/audit where required |
| Payment void/refund | Payment's canonical fund | Dedicated capability + exact assignment + lifecycle + reason/audit |
| Receipt issue/reprint | Underlying payment/allocation fund(s) | Receipt capability + authorization for every represented fund |
| Proof first attach | Parent payment's canonical fund | Separate attach capability + exact assignment; never trust supplied fund ID |
| Proof read/download | Payment-proof association and parent payment | Separate proof-read capability + exact assignment + asset/association checks |
| Proof replace | Parent payment's canonical fund | Dedicated capability + exact assignment + reason; retain prior version |
| Proof quarantine/restore | Parent payment and proof association | Dedicated capability + exact assignment + reason/audit |
| Proof after void/refund | Original parent payment and retained association | Deny ordinary operational read; separately approved audit path only |
| Document metadata/read/write | Canonical parent record and fund | Resolve parent first; no tambon-only shortcut |
| Export | Every included row and fund | Re-authorize at execution; reject or explicitly partition mixed unauthorized scope |
| Reports / dashboards | Every source row and fund | Do not calculate totals from partial or unauthorized datasets |
| Audit history | Target event's fund/resource | Explicit audit capability and scope; sensitive fields minimized |
| Multi-fund collection | Each allocation separately | All allocations pass before atomic commit; otherwise no partial write |

A UI filter, hidden menu item, client-supplied fund ID, cached assignment list, or signed URL is not authorization.

## 7. Admin full authority and safeguards

Admin must be able to manage all funds and tambons, including central funds, unassigned legacy records, and cross-scope investigations. Do not accidentally constrain Admin by the non-Admin assignment table.

For sensitive actions, Admin's privileged path should require:
- authenticated Admin identity and current active Admin status;
- a server-side reason code and meaningful explanation;
- explicit target resource and action;
- immutable audit event containing actor, reason, scope crossed, target, timestamp, and outcome;
- idempotency/correlation where the action can be retried;
- optional second approval only for actions the owner separately designates as high risk.

The reason requirement must not become a substitute for server-side authorization or audit. Admin full authority does not mean silent or untraceable changes.

## 8. Failure and conflict behavior

Fail closed when:
- assignment row is absent, inactive, expired, suspended, revoked, or malformed;
- staff profile is inactive or no longer maps to the authenticated identity;
- role and assignment context conflict;
- target fund cannot be resolved;
- parent payment/document relationship is missing or inconsistent;
- multiple candidate assignments conflict;
- effective dates overlap in an invalid way;
- assignment lookup fails or returns incomplete data;
- any allocation in a multi-fund operation is unauthorized.

Do not convert authorization failures into empty lists, zero balances, or successful partial writes. Return an explicit restricted/unavailable result and log a safe diagnostic without exposing sensitive record details.

## 9. Required test matrix

All tests must use synthetic data in a disposable environment. These are acceptance scenarios; none are claimed to have run.

| Scenario | Expected result |
|---|---|
| Treasurer assigned Fund A requests Fund A ledger with matching capability | Allow |
| Treasurer assigned Fund A requests Fund B in the same tambon | Deny |
| Collector assigned Fund A attempts a capability not granted to Collector | Deny |
| Staff assigned local fund attempts central fund | Deny |
| Staff explicitly assigned central fund with compatible capability | Allow within that central fund only |
| Non-Admin accesses a null-fund legacy payment | Deny and route to reconciliation |
| Staff has no assignment for the target fund | Deny |
| Assignment is suspended | Deny immediately on server re-check |
| Assignment is expired | Deny |
| Assignment is revoked after a payment was created | Preserve payment and audit; former assignee loses ordinary access |
| Another currently assigned Treasurer reads the historical payment | Allow only if current capability and assignment cover that fund |
| Former staff attempts access using stale session | Deny |
| Assignment role context conflicts with current role | Deny |
| Multi-fund request includes Fund A (assigned) and Fund B (unassigned) | Reject entire operation; no partial allocation |
| Two funds share one tambon | Assignment to one does not grant the other |
| Central fund has null tambon | Explicit central-fund assignment required |
| Admin performs cross-scope sensitive action without reason | Deny |
| Admin performs cross-scope sensitive action with reason | Allow and emit immutable audit |
| Parent payment fund differs from client-supplied fund ID | Ignore client value; use parent-derived fund and deny if unassigned |
| Proof URL is known but association is unauthorized | Deny |
| Export contains one unauthorized fund row | Reject or produce only a separately requested, explicitly scoped export; never leak the row |
| Assignment update races with another Admin update | Detect conflict; do not silently overwrite |
| Assignment service is unavailable | Deny non-Admin fund-sensitive access; do not use cached grants as authority |

Also test four tambons, multiple funds per tambon, central funds, all seven established role fixtures, inactive profiles, role downgrade, effective-date boundaries, and mixed allocation failures.

## 10. Migration and rollout plan — proposal only

No migration should be authored or applied until the owner approves the model and a disposable environment is available.

### Phase A — Inventory
- Enumerate all current staff profiles, role values, tambon values, fund registry rows, central-fund flags, and every fund-sensitive operation.
- Inventory legacy payment/document/application rows with null or ambiguous fund references using metadata-only, read-only methods.
- Record deployed-versus-repository schema differences before design is finalized.

### Phase B — Mapping and exception review
- Prepare a proposed staff-to-fund mapping for each staff member based on confirmed duties, not tambon inference.
- Identify multi-fund, central-fund, role-conflict, inactive-user, and no-assignment exceptions.
- Require owner review of each mapping. Do not auto-assign all funds in a tambon.

### Phase C — Disposable prototype
- Implement the candidate relation and authorization predicate only in a disposable environment.
- Test lifecycle, effective dates, revocation, concurrency, Admin override, parent-derived fund resolution, and all negative cases in Section 9.
- Test Auth/JWT, PostgREST, Storage, Edge Functions, exports, and report queries where applicable.
- Verify no path relies solely on frontend checks or stale JWT role/scope claims.

### Phase D — Shadow comparison
- Compare current decisions with the proposed explicit-assignment decisions using synthetic or approved sanitized fixtures.
- Produce a deny/allow difference report; investigate every unexpected difference.
- Do not shadow-write assignments or alter Production access during this phase.

### Phase E — Staged rollout
- Only after separate written approval: deploy schema and server enforcement in a controlled sequence, preserve the existing Admin-only Production staff-login gate, and keep non-Admin access disabled until role-specific loaders and all required endpoints pass.
- Enable one explicitly mapped role/fund cohort at a time after verification.
- Keep a kill switch that returns non-Admin fund-sensitive operations to deny-by-default without removing audit history.
- Do not enable normalized financial writes, proof lifecycle, or member application paths merely because assignment lookup works.

### Phase F — Reconciliation and rollback
- Reconcile every active assignment against the owner-approved mapping.
- Compare authorization logs, denied requests, and operational totals before widening access.
- Rollback must disable non-Admin fund-sensitive paths and restore the prior safe access gate; it must not delete assignment history, rewrite payment attribution, renumber receipts, or delete proof assets.
- Preserve audit events and investigate any unexpected allow before resuming.

## 11. Owner decisions required before implementation

1. Confirm the dedicated assignment relation as the preferred source of truth, or specify an existing trusted source that already provides equivalent exact-fund grants.
2. Confirm which staff roles may hold multiple fund assignments.
3. Confirm whether a local Treasurer may ever be assigned a central fund.
4. Confirm whether Collector assignments are separate from Treasurer assignments and whether first proof attachment is permitted.
5. Confirm Registrar fund assignment and application workflow by fund; welfare fund remains collection-only by default.
6. Confirm whether Auditor may receive read-only assignment to multiple funds and what fields/evidence are visible.
7. Confirm whether Executive reporting scope is fund-specific, organization-wide aggregate, or both.
8. Confirm whether assignment grants may be time-limited and who may approve backdated/future-dated changes.
9. Confirm the permitted historical audit path after assignment revocation.
10. Confirm the process and authority for resolving null-fund legacy records.

Until these decisions are confirmed, do not implement or infer grants from this proposal.

## 12. Release gate and explicit non-authorization

**Current recommendation: NO-GO for Production fund-assignment or non-Admin access changes.**

This proposal changes no application runtime, SQL, schema, migration, RLS, Storage, Edge Function, Auth, secrets, roles, assignments, member/payment records, or Production data. No live Supabase query was performed. No Vercel Preview, Deploy, or Production operation was performed. This document does not authorize Merge or implementation.

The next technical artifact after owner review should be a disposable-environment implementation and verification plan with exact schema/API diffs, test fixtures, migration order, rollback steps, and release evidence.
