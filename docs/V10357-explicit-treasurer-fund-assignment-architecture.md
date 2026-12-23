# V103.57 — Explicit Treasurer Fund Assignment Architecture

Status: approved design; repository-only. No migration or runtime authorization change is applied.

## Objective
Replace the current implicit same-tambon Treasurer fund scope with explicit Admin-managed assignments. A Treasurer can access only active funds assigned to that user, and only within the user's profile tambon. This is a server-enforced authorization boundary, not a UI filter.

## Proposed relation
Proposed table: private.v67_user_fund_assignments (final name subject to schema review).
- id uuid primary key;
- user_id uuid not null references the canonical profile/auth identity;
- fund_id uuid not null references public.v67_funds(id);
- status text constrained to active/revoked;
- assigned_by uuid not null;
- assigned_at timestamptz not null;
- revoked_by uuid null;
- revoked_at timestamptz null;
- revoke_reason text null;
- created_at/updated_at timestamps.
Use a partial unique index for one active row per (user_id, fund_id), or an equivalent transaction-safe uniqueness design. Retain revoked rows as history; do not overwrite the audit trail. Exact FK and profile table names must be confirmed against the complete current schema before drafting executable DDL.

## Assignment command
Expose a trusted Admin-only grant/revoke operation. It must:
1. derive the actor from auth.uid();
2. verify actor has active Admin authority server-side;
3. verify target user is an active Treasurer;
4. resolve the fund from the canonical fund table;
5. require fund active, non-central, and fund.tambon_id equals target user's profile tambon_id;
6. require a non-empty reason for grant/revoke;
7. write assignment state and immutable audit event atomically;
8. be idempotent for request key and reject key reuse with a different payload;
9. deny caller attempts to submit role, tambon or authority claims as trusted inputs.

## Authorization predicate
For Treasurer access to a resource, derive the canonical fund id through the database relationship and require all of:
- active authenticated Treasurer profile;
- effective operation-specific permission;
- active assignment for auth.uid() and canonical fund id;
- active canonical fund;
- canonical fund tambon equals active profile tambon;
- fund is not central.
Never accept a client-supplied fund id as the sole basis for access. Permission overrides may remove a capability but cannot widen assignment scope.

## Surfaces requiring consistent enforcement
Inventory and update only after schema and relationship review:
- fund reads and updates;
- member-fund relationship reads and writes;
- levy round and levy item reads/writes;
- payment records and payment claims/proofs;
- receipt and finance/report queries;
- Storage object access and Edge Function endpoints.
For child records, resolve fund through authoritative joins (payment/member/fund or levy_item/levy_round/fund); do not trust duplicate client fields. Every write must enforce both old-row USING and new-row WITH CHECK semantics where applicable.

## Admin UI
Add a dedicated assignment panel to user/role administration:
- list assigned funds and status;
- assign one or multiple funds;
- revoke with reason;
- show effective access and tambon boundary;
- prevent selecting cross-tambon and central funds;
- show audit history.
The UI is an operator convenience only; database/server enforcement is authoritative.

## Synthetic regression matrix
- assigned same-tambon active fund: allow;
- same-tambon unassigned fund: deny;
- cross-tambon grant and access: deny;
- central fund: deny;
- inactive user/fund: deny;
- revoked assignment: deny on next request;
- multiple funds per Treasurer: allow only assigned set;
- multiple Treasurers per fund: allow each active assignment;
- permission override cannot widen scope;
- spoofed user_id/fund_id/tambon_id/role: deny;
- grant/revoke requires active Admin and reason;
- immutable audit event on grant/revoke;
- concurrent duplicate grant idempotent;
- concurrent revoke/grant race has deterministic serializable outcome;
- Storage and Edge Function paths enforce the same predicate.

## Rollout sequence
1. Inspect full schema, existing private helpers, policies, Storage policies, Edge Functions and deployed drift. Read-only only.
2. Write a migration proposal and disposable PostgreSQL tests in repository.
3. Review SQL against actual schema; do not create a Supabase branch because that may incur cost unless separately approved.
4. Run repository/static tests and any existing CI workflow. Clearly report failures.
5. Prepare an isolated PR. Do not merge, apply migration, alter Production, enable payment-proof authorization, Preview or deploy without explicit approval.
