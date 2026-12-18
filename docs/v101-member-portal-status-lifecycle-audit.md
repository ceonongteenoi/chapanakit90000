# V101.36 — Member Portal Status and Lifecycle Access Audit

## Status

Repository-only audit and policy decision record. No application behavior, database schema, RLS, Auth, Storage, Edge Function deployment, business data, or environment was changed.

## Verified source facts

The current database contract defines these values for `v67_members.member_status`:

- `pending`
- `active`
- `suspended`
- `deceased`
- `archived`

The legacy import mapping currently maps:
- `ปกติ` → `active`
- `เสียชีวิต` → `deceased`
- `ตัดสิทธิ์` → `suspended`
- `เก็บถาวร` → `archived`
- `รออนุมัติ` → `pending`

The member portal Edge Function currently:
1. Reads and returns `member_status` in member profile responses.
2. During first-time activation, looks up the member by the ID-card hash and verifies the activation PIN; the inspected path does not check `member_status`.
3. During username/password login, verifies credentials, loads the member, and issues a session; the inspected path does not check `member_status`.
4. During existing-session validation, loads the member and refreshes session activity; the inspected path does not check `member_status`.
5. Has explicit session revocation for expiry, idle timeout, password change, username change, and logout, but the inspected member-status path does not itself revoke sessions.

These are source-level findings only. This audit does not assert whether access by a suspended, deceased, pending, or archived member is a defect; that is an unresolved business/privacy policy.

## Required policy decision

Before changing portal behavior, approve an explicit access matrix for the five existing statuses. At minimum decide:

| Member status | May activate portal? | May log in? | May view own payment history? | Existing sessions |
|---|---|---|---|---|
| pending | Unresolved | Unresolved | Unresolved | Unresolved |
| active | Unresolved | Unresolved | Unresolved | Unresolved |
| suspended | Unresolved | Unresolved | Unresolved | Unresolved |
| deceased | Unresolved | Unresolved | Unresolved | Unresolved |
| archived | Unresolved | Unresolved | Unresolved | Unresolved |

Do not infer that a non-active member should lose access to historical receipts. A deceased member's authorized representative/beneficiary access is a separate workflow and must not be implemented by sharing the member's credentials. If access is restricted, define whether restriction applies immediately to existing sessions and whether an Admin can grant a narrowly scoped, audited exception.

## Implementation requirements after approval

- Enforce the approved matrix consistently in activation, login, and every existing-session request.
- Re-read status from the database for each protected request; do not trust browser state or a cached status.
- If a status transition requires session revocation, perform the status update and session revocation atomically in a trusted database command.
- Preserve payment/receipt history; portal access restriction must not alter financial records.
- Record actor, reason, timestamp, and resulting status transition in append-only audit history.
- Add tests for every status across activation, login, member profile, payment history, session continuation, and concurrent status changes.
- Keep representative/beneficiary access separate with its own authorization and audit trail.

## Safety boundary

This PR is documentation-only. It does not select a status policy, change the portal, modify Supabase, deploy an Edge Function, enable Preview, deploy Production, or authorize a merge.

## V101.37 follow-up — generic status write boundary

A source review of the current `supabase/functions/v70-sync/index.ts` adds a second side to the lifecycle question:

- The generic `member` update allowlist includes `member_status`.
- The allowed-value validator checks only that the new value is one of the five enum values; it does not define a transition graph, require a reason, or bind a status change to a dedicated lifecycle command.
- The generic update path stamps `updated_at` and `updated_by` for member updates, then performs the business-table update through the caller-JWT client. Database RLS remains the authorization boundary for that request.
- The generic status transition guard inspected in this file is for financial entities; it does not apply a member-status transition policy.
- The Sync operation ledger is written separately using the service-role client. The business mutation and ledger finalization are separate requests, not one atomic database transaction.

This is a source-code finding, not proof that an unauthorized role can change member status. Effective database grants, RLS policies, and deployed Edge Function version still determine the actual reachable permission boundary. The current repository source does, however, expose a generic status-update route to callers who already pass the database's member UPDATE policy.

### Required control before status transitions are enabled as a business workflow

1. Define allowed transitions among the five existing statuses, including which transitions are reversible and which require a correction workflow.
2. Require a reason and effective date for consequential transitions; derive actor identity from authenticated context.
3. Decide whether status changes require approval and separation of duties.
4. Replace generic `member_status` updates with a dedicated atomic lifecycle command, or otherwise prove an equally strong database-enforced boundary. Do not rely only on the frontend or Edge Function allowlist.
5. In the same transaction, update status, revoke sessions if the approved access matrix requires it, append audit evidence, and persist the idempotent command result.
6. Test direct PostgREST attempts to change `member_status`, including bypass attempts that do not call Sync.
7. Keep member identity, membership-in-fund, applications, payments, claims, receipts, and document history intact during ordinary status transitions.

No member-status transition policy is chosen by this document. No runtime code or database behavior is changed.
