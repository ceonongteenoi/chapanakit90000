# V103.17 — Role Authorization Matrix and Adversarial Test Contract

## Status and safety boundary

Design and static-test contract only. No role permission is granted by this document. No production schema, RLS, Auth, Storage, RPC, Edge Function, frontend runtime, or data is changed. No PR, Vercel Preview, Merge, or Deploy is created.

This document converts the V103.16 assignment/capability proposal into an explicit deny-by-default matrix. The role names below are those already observed in the project; the owner has not approved the detailed permissions for non-Admin staff roles.

## Authorization decision

A staff operation is allowed only when every applicable condition is true:

`verified actor` AND `active profile` AND `approved capability` AND `active exact-fund assignment` AND `matching geographic scope (if required)` AND `valid record-state transition`.

Any missing, ambiguous, expired, future-dated, revoked, or inconsistent input means deny. A client-provided actor, role, Admin flag, fund, tambon, assignment ID, or capability never supplies authority. The server resolves the target fund/tambon from the stored record and actor identity from verified auth context.

## Capability vocabulary

These are capability identifiers for review, not implemented grants:

| Capability | Intended boundary |
|---|---|
| `staff.dashboard.read` | Read only the authorized staff dashboard projection |
| `application.list` | List privacy-minimized application summaries |
| `application.read_sensitive` | Read sensitive applicant fields/documents only when necessary |
| `application.register` | Create/submit an application |
| `application.review` | Review and request corrections |
| `application.decide` | Approve or reject within an approved workflow |
| `payment.collect` | Record a collection/payment |
| `payment.reconcile` | Reconcile collection and financial records |
| `report.read` | Read reports within the same authorized scope |
| `report.export` | Export only fields and records authorized for the actor |
| `audit.read` | Read audit events within explicitly authorized scope |
| `staff.assignment.manage` | Grant/revoke staff assignments under an approved governance workflow |
| `staff.policy.manage` | Change centrally governed role capabilities |

## Role matrix — approval required

Legend: **A** = explicitly stated owner requirement; **U** = unresolved and must remain denied until approved; **N/A** = not a staff capability.

| Role | Dashboard | Applications | Sensitive applicant data | Decisions | Collection | Reconcile | Reports/export | Audit | Manage access |
|---|---|---|---|---|---|---|---|---|---|
| Admin | A: all | A: all | A: all | A: all | A: all | A: all | A: all | A: all | A: all, audited |
| Executive | U | U | U | U | U | U | U | U | U |
| Treasurer | U | U | U | U | U | U | U | U | U |
| Registrar | U | U | U | U | U | U | U | U | U |
| Collector | U | U | U | U | U | U | U | U | U |
| Auditor | U | U | U | U | U | U | U | U | U |
| Member | N/A — separate member portal | N/A — own self-service only | N/A — own minimum necessary fields only | N/A | N/A | N/A | N/A | N/A | N/A |

Admin's owner-stated “do everything” requirement must be implemented as a distinct server-side, auditable superuser policy, not a client-side role flag. The Admin identity, activation, and emergency revocation process still require secure governance.

The U entries are not recommendations to grant access. They are explicit unresolved decisions. Until approved, non-Admin staff privileged actions must be denied. The Member portal must not share staff loaders or staff RPC authority.

## Adversarial test matrix

All tests below are expected to return deny or zero unauthorized rows unless a row explicitly describes a permitted, separately approved Admin path.

| ID | Attack / boundary | Expected result |
|---|---|---|
| T01 | No staff-to-fund assignment | Deny |
| T02 | Assignment to Fund A, request Fund B | Deny; no existence leak |
| T03 | Selected-tambon assignment, request another tambon in same fund | Deny |
| T04 | Assignment revoked | Deny |
| T05 | Assignment expired | Deny |
| T06 | Assignment starts in future | Deny |
| T07 | Profile disabled/suspended | Deny |
| T08 | Capability absent or unresolved for role | Deny |
| T09 | Capability exists but exact fund assignment absent | Deny |
| T10 | Client changes actor/user ID | Ignore forged identity; derive verified actor |
| T11 | Client changes role or adds Admin=true | Ignore forged privilege; resolve server-side role |
| T12 | Client changes fund/tambon/assignment ID | Resolve from stored target; deny mismatch |
| T13 | Member session invokes staff RPC/loader | Deny |
| T14 | Cross-fund search or detail lookup | Zero unrelated records; non-enumerating response |
| T15 | Cross-fund export/report | Zero unrelated records and fields |
| T16 | Attachment/signature URL from another fund | Deny; no signed URL issued |
| T17 | Audit screen requested outside assignment | Deny |
| T18 | Collector attempts approve/reject | Deny unless a separately approved capability exists |
| T19 | Auditor attempts write/collect | Deny unless separately approved capability exists |
| T20 | Welfare collection-only fund application submit | Deny |
| T21 | Admin performs privileged operation | Allow only via explicit server-side Admin policy; emit audit event |
| T22 | Assignment revoked concurrently with command | Transactional ordering; no operation after effective revocation |
| T23 | Capability policy changed concurrently | One consistent policy version per transaction; fail closed on mismatch |
| T24 | Client alters requested DTO fields/column selection | Return only server-defined DTO fields |

## Read-path parity requirements

The same authorization function/policy must govern list, search, detail, dashboard aggregates, reports, exports, attachments, signatures, and audit views. A protected write command alone is insufficient if a legacy read path can still expose raw `applicant_data`.

- Filter rows server-side by actor + capability + exact fund + optional tambon scope before serialization.
- Use separate DTO projections; never return a universal raw applicant payload to every role.
- Attachment access must verify the parent application and assignment before issuing a short-lived signed URL.
- Search and duplicate warnings must not reveal names, ID numbers, application IDs, or documents from another fund.
- Exports must apply the same row and field authorization as on-screen reads.
- Member self-service must be separately authenticated and limited to the member's own record.

## Required evidence before any Production implementation

1. Owner-approved capability matrix for each non-Admin role.
2. Canonical fund/program and tambon identifiers, including the explicit collection-only welfare state.
3. Verified Supabase Auth/PostgREST integration with signed JWTs; the local `auth.uid()` shim is insufficient.
4. Real RLS and RPC negative tests using separate authenticated sessions and adversarial request bodies.
5. Read-path coverage for dashboard, search, details, reports, exports, files, signatures, and audit.
6. Concurrency tests for assignment revoke/grant and policy-version changes.
7. Independent review of Admin governance and audit trail.
8. Proof that tests use disposable data and do not touch Production.

## Approval decisions still outstanding

- Exact permissions for Executive, Treasurer, Registrar, Collector, and Auditor.
- Whether roles are mutually exclusive or may be combined.
- Which roles may be fund-wide versus selected-tambon.
- Whether any non-Admin role may read sensitive applicant data or attachments.
- Who can grant/revoke assignments and whether dual approval is required.
- Member portal identity verification and recovery model.
- Canonical fund/tambon IDs and welfare-fund application activation policy.

Do not infer answers from job titles, existing profile fields, historical access, or UI visibility.

## Release boundary

This is a planning/test-contract artifact only. It does not authorize implementation or deployment. No Production resource or record was accessed or modified by this change.
