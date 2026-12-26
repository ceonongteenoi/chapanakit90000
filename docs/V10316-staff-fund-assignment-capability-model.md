# V103.16 — Staff-to-Fund Assignment and Capability Model Proposal

## Status

Design proposal only. This document does not create tables, migrations, RLS policies, RPCs, Edge Functions, frontend changes, or Production data changes. It does not grant any staff member access.

## Why this model is required

The current audited structure has a single role and nullable tambon_id on v67_profiles, but no explicit staff-to-fund assignment relation. A matching tambon is not proof of authority over a fund. A client-supplied fund ID, role name, or tambon ID must never grant access.

The application command prototype accepts an application identifier and derives actor identity from auth.uid(), but it does not yet enforce an authoritative staff-to-fund assignment. Production staff access must remain Admin-only until the complete server-side authorization path is implemented and verified.

## Proposed authorization layers

Authorization should require all applicable layers:

1. **Authenticated actor** — resolved from the verified Supabase request context, never from a caller-supplied actor ID.
2. **Active profile** — actor has an active staff profile; disabled or suspended profiles are denied.
3. **Role capability** — the actor's effective role grants the requested action (for example, view applicant summary, register application, review, approve, collect payment, reconcile, or audit).
4. **Explicit fund assignment** — actor has an active assignment to the exact fund/program that owns the target record.
5. **Optional geographic scope** — when a fund is subdivided by tambon, the assignment must explicitly include the permitted tambon scope. Geographic scope narrows an existing fund assignment; it never creates one.
6. **Record-state rule** — the requested action is valid for the current application/payment lifecycle state.

All checks must occur server-side within the protected read/write path. UI visibility is not an authorization boundary.

## Proposed logical data model

### staff_fund_assignments

Suggested fields:
- id (UUID primary key)
- user_id (FK to auth/profile identity)
- fund_id (FK to canonical fund/program registry)
- scope_type (fund-wide or selected-tambons)
- is_active
- valid_from, valid_until (optional time bounds)
- created_by, created_at
- revoked_by, revoked_at, revocation_reason
- assignment_version

Constraints and rules:
- A selected-tambons assignment must have one or more explicit scope rows.
- A fund-wide assignment must not depend on profile.tambon_id.
- Prevent overlapping active duplicate assignments for the same actor/fund/scope.
- Revocation is auditable; do not hard-delete assignment history.
- A new assignment or changed scope increments its version and records an audit event.
- No default assignment is inferred from role, profile location, or past activity.

### staff_fund_assignment_tambons

Suggested fields:
- assignment_id (FK)
- tambon_id (FK to canonical tambon registry)
- primary key (assignment_id, tambon_id)

This child relation is used only when scope_type is selected-tambons. It does not independently authorize access.

### role_capabilities

Suggested fields:
- role_code
- capability_code
- allowed
- effective_from, effective_until
- policy_version

Capability definitions must be centrally controlled. A role label supplied by the browser is informational only; the server resolves the actor's effective role from trusted records.

### Authorization audit

Record grant, scope change, revoke, denied privileged operation, and policy-version changes with actor, target user, fund, capability, reason, timestamp, and correlation/command ID. Avoid copying applicant PII into authorization audit rows.

## Role behavior requiring explicit confirmation

Known role labels in the current project include Admin, Executive, Treasurer, Registrar, Collector, Auditor, and Member. This proposal does not assign capabilities to them.

A future capability matrix must explicitly define each role's allowed actions and data fields. In particular:
- Admin: user has stated Admin must be able to do everything; implement as an explicit, audited superuser capability, not a client-side role toggle.
- Executive: do not assume full access until the owner approves the exact scope.
- Treasurer: financial collection/reconciliation capabilities must be separated from applicant identity/document access.
- Registrar: application registration and applicant details must be scoped to assigned funds/tambons.
- Collector: collection tasks must not imply permission to approve applications or browse full applicant documents.
- Auditor: read-only access must be separately scoped; no write or collection authority by implication.
- Member: member self-service must use a separate portal/session and privacy-minimized self-record access, not staff loaders.
- Reviewer/other role names: not confirmed; do not add until the owner confirms.

These are separation-of-duties design boundaries, not an approved final role matrix.

## Server-side decision contract

For every protected operation, resolve:

- actor from verified auth context;
- effective active role and capabilities;
- exact target fund and (where applicable) tambon from the stored target record, not from the request body;
- active assignment matching actor + exact fund + requested geographic scope;
- capability matching the requested action;
- lifecycle transition and version constraints.

Deny by default. Return minimal errors that do not reveal whether another fund contains a matching applicant. Do not expose unrelated application IDs, names, identity numbers, or documents in cross-fund warnings.

For a collection-only welfare fund, application capabilities remain disabled until the owner explicitly authorizes welfare applications and defines their eligibility rules. A fund assignment alone must not enable an application workflow.

## Read-path requirements

- Query by authorized fund/scope on the server before returning rows.
- Return privacy-minimized DTOs per capability; do not reuse a broad raw applicant_data payload for every role.
- Apply the same authorization contract to exports, reports, search, detail views, attachments, signatures, and audit screens.
- Never trust a browser-supplied fund filter as the security boundary.
- Test that changing IDs in the request cannot retrieve another fund's record.
- Keep member self-service separate from staff authorization.

## Required tests before Production consideration

1. No active assignment → deny.
2. Assignment to Fund A → deny access to Fund B.
3. Selected-tambon assignment → deny another tambon in the same fund.
4. Revoked, expired, future-dated, or suspended assignment → deny.
5. Role lacks capability → deny even with fund assignment.
6. Capability present but no fund assignment → deny.
7. Client spoofs role, fund ID, tambon ID, actor ID, or Admin flag → no privilege increase.
8. Cross-fund search, exports, reports, attachments, and detail reads return no unrelated data.
9. Admin override is explicit, audited, and tested separately.
10. Assignment grant/revoke races and policy changes are handled transactionally.
11. Member session cannot call staff capabilities.
12. Welfare collection-only fund cannot submit applications.

Tests must use a disposable Supabase-compatible stack or verified Auth/PostgREST integration, not only the local auth.uid() shim.

## Decisions still needed before implementation

- Canonical fund/program IDs and whether each fund is subdivided by tambon.
- Whether staff can have multiple roles concurrently or one effective role only.
- Exact capability matrix for Executive, Treasurer, Registrar, Collector, and Auditor.
- Whether fund-wide or selected-tambon assignment is allowed per role.
- Who can grant/revoke assignments and what approval workflow is required.
- Exact Member portal identity/session design.

No values should be inferred from the existing single profile role/tambon field.

## Release boundary

No schema, RLS, Auth, Storage, RPC, Edge Function, frontend runtime, Production record, PR, Vercel Preview, Merge, or Deploy was changed or created.
