# V103.03 — Capability Matrix and Scope Authorization Proposal

Status: proposal for business-owner review. This matrix is a permission-design artifact, not an active grant of access and not evidence that current production authorization matches it.

## 1. Purpose and governing rules

The matrix translates Direction C into explicit operation-level capabilities. It is intentionally conservative until actual staff duties, role assignments, fund/tambon scopes, and existing server enforcement are verified.

1. Admin retains full administrative capability across all funds and tambons. Sensitive cross-scope actions must require a reason and create an immutable audit event.
2. Every non-Admin role is constrained by an assigned fund and/or tambon scope. No scope means no access.
3. Navigation visibility and disabled buttons are usability controls only. Every API, database operation, and file operation must enforce authorization server-side.
4. Deny by default. A capability not explicitly granted is denied.
5. Read, create, update, approve, export, and evidence operations are separate capabilities; one does not imply another.
6. A user's role, active status, and current scope must be resolved from trusted server-side records. Client payloads and stale JWT metadata are not authoritative.
7. The welfare fund remains collection-only. No application or eligibility workflow is enabled for it without a separate owner decision.
8. This matrix does not authorize changes to Production roles, policies, data, schema, Storage, Auth, or application runtime.

## 2. Legend

- **P** — proposed capability within the assigned scope; still requires owner approval and implementation verification.
- **C** — conditional; must remain disabled until the stated decision or prerequisite is approved.
- **D** — deny by default.
- **Admin*** — Admin may perform the operation, but sensitive or cross-scope actions require a reason, server-side authorization, and audit.
- **N/A** — not applicable to this role.

The entries below are recommendations, not final grants. No user should receive a permission solely because this document contains a P.

## 3. Role families

| Role family | Intended responsibility | Scope model |
|---|---|---|
| Admin | System administration and full operational oversight | All funds and tambons |
| Treasurer | Financial operations, receipts, reconciliation | Explicitly assigned fund/tambon |
| Collector | Front-line collection and payment intake | Explicitly assigned collection fund/tambon |
| Registrar | Member records and application processing | Explicitly assigned fund/tambon |
| Reviewer / Auditor | Independent review and oversight | Explicitly assigned review fund/tambon; read-only by default |
| Executive | Management oversight and approved summary reporting | Explicitly assigned organization/fund scope; exact access requires owner decision |
| Member | Self-service access to own verified membership information | Own verified identity and own eligible records only |

Do not assume Executive and Reviewer/Auditor are interchangeable. Confirm whether these are separate real-world roles and what data each may see.

## 4. Capability matrix — operational records

| Capability | Admin | Treasurer | Collector | Registrar | Reviewer / Auditor | Executive | Member |
|---|---:|---:|---:|---:|---:|---:|---:|
| Read member directory | Admin* | C | C | P | C | C | D |
| Read own member profile | Admin* | P | P | P | P | P | P |
| Create member record | Admin* | D | C | P | D | D | D |
| Update member record | Admin* | C | C | P | D | D | D |
| Change member status | Admin* | D | D | C | D | D | D |
| Submit member application | Admin* | D | D | P | D | D | C |
| Review application | Admin* | D | D | C | C | D | D |
| Approve / reject application | Admin* | D | D | C | C | D | D |
| View fund rules/settings | Admin* | P | P | P | P | C | C |
| Change fund rules/settings | Admin* | D | D | D | D | D | D |
| Read payment ledger | Admin* | P | C | D | C | C | D |
| Create collection/payment | Admin* | P | P | D | D | D | D |
| Update payment metadata | Admin* | C | C | D | D | D | D |
| Approve payment correction | Admin* | C | D | D | D | D | D |
| Void payment | Admin* | C | D | D | D | D | D |
| Refund payment | Admin* | C | D | D | D | D | D |
| Read/reprint receipt | Admin* | P | C | D | C | C | D |
| Export operational/financial data | Admin* | C | D | C | C | C | D |
| View audit history | Admin* | C | D | C | P | C | D |
| Administer users and roles | Admin* | D | D | D | D | D | D |
| Configure fund/tambon scope | Admin* | D | D | D | D | D | D |

Conditional entries require a separately documented use case, least-privilege scope, and negative tests. In particular, member self-service application submission must not accidentally enable the welfare fund application workflow.

## 5. Capability matrix — payment evidence and sensitive operations

| Capability | Admin | Treasurer | Collector | Registrar | Reviewer / Auditor | Executive | Member |
|---|---:|---:|---:|---:|---:|---:|---:|
| View payment proof | Admin* | C | D | D | C | D | D |
| Attach first proof | Admin* | P | C | D | D | D | D |
| Replace proof | Admin* | C | D | D | D | D | D |
| Quarantine proof | Admin* | C | D | D | D | D | D |
| Restore proof | Admin* | C | D | D | D | D | D |
| Delete proof asset | Admin* | D | D | D | D | D | D |
| View prior proof versions | Admin* | C | D | D | C | D | D |
| Access cross-scope proof | Admin* | D | D | D | D | D | D |
| Review retained proof after void/refund | Admin* | C | D | D | C | D | D |

Recommended initial boundary: Collector has no proof read/replace capability; first attachment is a separate decision and must be restricted to an assigned scope. Treasurer proof access and replacement remain conditional until accepted file types, byte limits, reason requirements, and retention rules are approved. Reviewer/Auditor proof visibility is not automatic merely because the role is read-only.

## 6. Scope enforcement model

Each authorization decision must evaluate all applicable dimensions:

- **Actor:** authenticated identity, active status, staff profile, role, and assigned capabilities.
- **Resource:** resource type, canonical record ID, owning member, fund, and tambon.
- **Operation:** exact requested action, not a broad role label.
- **Lifecycle:** current record state and permitted state transition.
- **Context:** reason code/text where required, idempotency key for retryable writes, and request correlation.
- **Audit:** actor, effective role, scope, action, target, timestamp, outcome, and reason where applicable.

Rules:
- Admin may cross fund/tambon scope only through the privileged path with a reason and audit.
- Non-Admin access requires an explicit matching scope. Do not infer access from a member's other fund enrollment.
- Multi-fund operations must authorize every allocation independently; authorization to one fund does not authorize another.
- Exports must re-check scope at execution time and must not rely on the page's currently filtered rows.
- File access must authorize the payment-to-proof association and the underlying asset separately. Knowing a storage path or URL is never authority.
- Member self-service must resolve the member identity server-side and return only a minimal, privacy-reviewed response.

## 7. Required negative and positive tests

Before any implementation is considered ready, test every role against each resource class using synthetic data in a disposable environment.

1. Unauthenticated request is denied for all protected operations.
2. Suspended or inactive staff account is denied even if an old session/JWT exists.
3. A role without a capability is denied even when the UI exposes a direct API call.
4. A user assigned to Fund A cannot read or mutate Fund B records.
5. A user assigned to Tambon A cannot access Tambon B records unless an approved cross-scope rule exists.
6. A Collector cannot replace, quarantine, restore, or read proof by default.
7. A Treasurer cannot perform user/role administration.
8. A Registrar cannot create, void, refund, or export financial records by default.
9. Reviewer/Auditor cannot mutate records or use file URLs to bypass evidence authorization.
10. Executive receives no detailed member/financial data until the exact oversight use case is approved.
11. Member cannot enumerate other members, view staff notes, ID-card values, payment proof, or another member's payment history.
12. Admin cross-scope sensitive action without a reason is denied; with a valid reason it succeeds and emits an audit record.
13. Role downgrade, scope removal, and account suspension take effect without waiting for a stale client session to expire.
14. A multi-fund transaction fails safely if any individual fund allocation is unauthorized.
15. Export and signed-file read endpoints enforce the same server-side scope as their source records.

## 8. Owner decisions required

| Decision | Required confirmation |
|---|---|
| Role inventory | Confirm whether Executive, Reviewer, and Auditor are separate roles or aliases |
| Treasurer scope | Confirm whether Treasurer is fund-specific, tambon-specific, or both |
| Collector authority | Confirm collection entry, correction, first proof attachment, and receipt reprint boundaries |
| Registrar authority | Confirm application approval rights versus intake-only duties |
| Member self-service | Confirm whether members may submit applications or only check eligibility/status |
| Executive visibility | Confirm whether Executive sees aggregate reports only or member-level details |
| Oversight evidence | Confirm whether Auditor/Reviewer may view payment proof and under what conditions |
| Financial correction | Confirm who may approve correction, void, refund, and export |
| Admin safeguards | Confirm reason-required actions and whether a second approver is needed for selected high-risk actions |

Until decisions are made, conditional capabilities remain disabled and no production permission changes should be inferred.

## 9. Implementation and release gates

- Inventory current UI routes, API endpoints, database policies, Storage policies, and role/scope records.
- Map each existing operation to one capability identifier; identify legacy paths that bypass the intended server boundary.
- Produce an implementation diff and migration/policy proposal separately from this matrix.
- Add positive and negative tests for every role, operation, fund, and tambon boundary.
- Test account suspension, role downgrade, and scope changes.
- Verify audit atomicity for privileged and financial actions.
- Use a disposable Supabase environment for Auth, PostgREST, Storage, signed URL, and Edge Function tests.
- Do not apply role/policy/schema changes to Production without a separate explicit approval.
- Do not run Preview, Deploy, or Merge without a separate explicit approval.

## 10. Explicit non-authorization

This document does not change runtime code, roles, grants, SQL, schema, migrations, RLS, Storage, Edge Functions, Auth, secrets, Production data, or external integrations. It does not authorize Preview, Deploy, Merge, bulk updates, or deletion of legacy records.
