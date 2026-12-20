# User Access Administration — Rebuild V1

**Status:** Sandbox design contract; not a production account-management implementation.
**Data:** Synthetic identifiers only. No email, phone, password, national ID, or real account data.

## 1. Purpose

Provide an administrative workflow to assign a user role, fund scope, tambon scope, and account status. The current UI simulator is browser-memory-only and must never be treated as a source of authorization truth.

## 2. User access record

Proposed logical fields:
- `user_id`: immutable internal identity reference.
- `role_key`: one approved role (Admin, Registrar, Reviewer, Approver, Treasurer, Auditor, Member).
- `fund_scope`: explicit set of fund identifiers.
- `tambon_scope`: explicit set of tambon identifiers.
- `account_status`: active, suspended, or pending_invitation.
- `effective_from` / `effective_until`: optional assignment validity.
- `created_by`, `updated_by`, `created_at`, `updated_at`: server-controlled attribution.

Never store passwords in this access record. Authentication credentials and invitation/reset flows belong to the identity provider.

## 3. Assignment validation

- Deny by default; suspended or pending accounts cannot execute business commands.
- Admin may be assigned all configured fund and tambon scopes.
- Every non-Admin staff role requires explicit fund and tambon assignments; no implicit global scope.
- Member access is self-only. Fund/tambon scope is not permission to read another member's record.
- Reviewer cannot approve; Treasurer cannot approve applications or manage roles.
- Welfare fund remains collection-only. Do not grant application submit/review/approve actions there.
- Validate role, capability, fund, tambon, account status, record ownership, and workflow state server-side on every command.
- A client-side validation result is advisory only.

## 4. Lifecycle

1. Admin selects an existing identity or initiates an invitation through the approved identity provider.
2. Assign role and explicit fund/tambon scopes.
3. Validate separation-of-duty and business constraints.
4. Require a reason for privileged changes.
5. Commit the assignment transaction server-side.
6. Write an immutable audit event in the same transaction where feasible.
7. Revoke or expire sessions/claims when an account is suspended or its privileges are reduced.
8. Verify the effective permissions by server-side authorization tests.

The Sandbox prototype does not implement identity invitations, password resets, session revocation, persistence, or real audit logging.

## 5. Audit event minimum

Record actor identity, target user reference, action, before/after role and scope (redacted as needed), reason, timestamp, request/correlation ID, outcome, and source context. Audit events must be append-only and protected from alteration by ordinary administrators. Do not put passwords, tokens, full national IDs, or document URLs in audit payloads.

## 6. Acceptance tests

| ID | Scenario | Expected result |
|---|---|---|
| UA-01 | Assign non-Admin role with all-fund scope | Reject; explicit fund scope required |
| UA-02 | Assign non-Admin role with all-tambon scope | Reject; explicit tambon scope required |
| UA-03 | Member attempts global member-list scope | Reject; self-only access |
| UA-04 | Suspend an account | Deny login/business commands and revoke active access |
| UA-05 | Treasurer receives application.approve | Reject by separation-of-duty policy |
| UA-06 | Reviewer receives application.approve | Reject unless separately approved policy and role are introduced |
| UA-07 | Any role attempts welfare application action | Reject while welfare remains collection-only |
| UA-08 | Admin changes role or scope | Require reason and append immutable audit event |
| UA-09 | User scope is changed while a session is active | Server must enforce updated scope; invalidate stale claims/session as required |
| UA-10 | Client tampers with role/scope payload | Server ignores client authority and derives authorization from trusted records |

## 7. Production gate

Do not connect this workflow to Production until the organization confirms role definitions and assignments, a separate non-production identity/backend environment exists, server-side authorization and RLS tests pass, audit integrity and session-revocation behavior are verified, and the owner explicitly approves the release.