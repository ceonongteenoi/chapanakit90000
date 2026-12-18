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