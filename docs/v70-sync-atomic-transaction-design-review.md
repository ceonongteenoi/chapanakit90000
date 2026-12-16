# v70-sync atomic transaction execution design review

Status: design-only review. No Production DDL, RLS, grants, function, or data was changed.

Inspection date: 2026-12-16
Repository branch: `fix/admin-intelligence-content-range-semantics`

## 1. Verified current boundary

The deployed v70-sync v7 source uses two Supabase clients for a single logical operation:

1. A service-role client inserts and later finalizes `v70_sync_operations`.
2. A caller-JWT client writes the business table, so the existing authenticated RLS policies apply.

These calls are separate PostgREST/database transactions. A business write can therefore commit while ledger finalization fails, leaving an ambiguous `pending` ledger record. The current design cannot provide atomic idempotency across the ledger and business row.

Production metadata confirms:

- `v70_sync_operations` has a unique constraint on `(user_id, operation_key)`; its 30-day `expires_at` default does not release the unique key.
- RLS on `v70_sync_operations` has a deny-all policy for `anon` and `authenticated`. Only `service_role` has table grants.
- The business tables grant DML to `authenticated`, with row scope enforced by existing policies.
- Business table owners are privileged; the existing table policies target `authenticated`.
- `private.v67_has_permission(text)`, `private.v67_profile_role()`, `private.v67_profile_tambon()`, and `private.v67_profile_member()` are SECURITY DEFINER helpers owned by `postgres`, use an empty search path, and derive identity from `auth.uid()`.
- `v67_payments`, `v67_expenses`, and `v67_members` have row-audit triggers invoking `private.v67_audit_row()`. The trigger is SECURITY DEFINER, uses an empty search path, and takes a transaction-scoped advisory lock for the audit hash chain.
- No row-audit trigger was found on `v70_donations`, `v67_member_funds`, or `v67_member_beneficiaries`.
- `v67_payments.receipt_no` remains globally unique. A per-fund sequence cannot be enabled safely until the uniqueness scope and payment/donation document-series policy are resolved.

## 2. Why a simple RPC conversion is unsafe

A SECURITY INVOKER RPC would preserve the caller's database role, but it cannot write the operation ledger while the current deny-all RLS policy and lack of authenticated table grants remain in place.

A SECURITY DEFINER RPC owned by `postgres` or another BYPASSRLS/table-owner role could write the ledger, but it would also bypass the business-table RLS boundary. That would silently replace the current fund/tambon/member authorization with privileged writes.

Do not solve this by using the service-role client for all business writes, by trusting a client-supplied actor ID, or by assuming that `auth.uid()` alone is sufficient authorization.

## 3. Candidate execution model for review

The safest candidate to prototype is a narrowly privileged database executor role, not the existing service role:

- Create a dedicated NOLOGIN role with neither SUPERUSER nor BYPASSRLS.
- Do not make it the owner of the business tables.
- Give it only the table privileges needed for the approved operation allowlist; do not grant DELETE or broad schema privileges.
- Make the single transaction RPC SECURITY DEFINER and owned by that dedicated role.
- Keep the RPC in an exposed schema only if required by the Data API; revoke EXECUTE from PUBLIC and anon, and grant EXECUTE only to authenticated.
- Add explicit RLS policies for the executor role on each target table. These policies must mirror the effective current fund/tambon/member scope and permission rules, using the verified active profile and permission-override helpers.
- Keep the operation ledger inaccessible to direct browser table access. The RPC's narrowly scoped executor policy should bind every ledger row to `auth.uid()`.
- Do not assume existing `TO authenticated` policies automatically apply while the function runs as the executor role. The role-targeted policies are a deliberate part of this design and must be tested.
- Confirm experimentally that `auth.uid()` and the existing profile/permission helpers still resolve the caller from the request JWT inside the SECURITY DEFINER RPC.
- Use a fixed entity/operation allowlist and static SQL branches. Never accept arbitrary table names, column names, SQL fragments, or actor IDs from the request.
- Set an empty search path on privileged functions and schema-qualify every object reference.

This is a candidate architecture, not an approved migration. Before implementing it, inspect role membership, grants, default privileges, function execute grants, and every relevant RLS policy. If the executor-role approach cannot preserve the current effective policy semantics, stop and redesign rather than weakening RLS.

## 4. Single-transaction operation sequence

Within one database transaction:

1. Read the caller from `auth.uid()`; require an active `v67_profiles` row. Never accept `user_id` as authoritative input.
2. Validate entity, operation, UUIDs, allowed fields, enum values, amount/date constraints, and required reasons.
3. Normalize the payload and compute its canonical hash inside the trusted server/database boundary. Do not trust a client-supplied hash.
4. Attempt to reserve `(auth.uid(), operation_key)` under the existing unique constraint.
5. If a matching completed operation exists, return its stored original response. If the same key has a different hash/entity/operation, return conflict. Concurrent identical inserts must serialize on the unique index; after the first transaction commits, the second reads and replays the completed response.
6. Resolve current permission overrides and enforce fund, tambon, member, and state-transition rules before business writes.
7. Perform the allowlisted business write. Existing row-audit triggers must execute in the same transaction.
8. Store the exact response and mark the operation completed in the same transaction.
9. Commit once.

Failure semantics to implement and test:

- If the transaction aborts due to an infrastructure/database failure, the operation reservation, business row, audit event, and any receipt counter update all roll back together. A retry with the same key can safely attempt the operation again.
- For a deterministic business rejection that should be remembered, use a database subtransaction/savepoint: roll back any business-side effects, then persist a failed operation response in the outer transaction. Do not mark a failed operation if any business write survived.
- Never leave a committed pending ledger row after the business row commits.
- Never release a key merely because `expires_at` has passed. Any future archival must retain a durable deduplication tombstone.

## 5. Audit prerequisites

Before enabling write operations for a table:

- Confirm its audit trigger is present, active, and writes to the same immutable audit chain.
- Add and test equivalent row-audit coverage for donations, member-fund relationships, and beneficiaries before enabling writes to those tables.
- Preserve the existing audit function's transaction-scoped advisory lock and hash-chain behavior.
- Verify the audit event actor and role are populated from the authenticated request context inside the executor function.
- For administrative overrides, require a reason and persist the reason (or an approved immutable digest plus retained reason record) in audit history.
- Do not treat a UI log or a returned response as a substitute for the database audit event.

## 6. Receipt allocation is a separate gated dependency

Do not include receipt allocation in the first RPC implementation until the actual document-series policy is finalized:

- Scope the counter by verified `fund_id` plus explicit `document_series`.
- Confirm whether payment and donation receipts share or use separate series.
- Reconcile the current global unique constraint on `v67_payments.receipt_no` with the confirmed numbering scope.
- Preserve all existing receipt numbers; never renumber historical rows.
- When approved, counter allocation must be locked and committed/rolled back in the same transaction as the receipt-bearing business row and operation response.

The user's requirement that each group/fund restarts at 0001 remains the product rule; the unresolved point is only the precise document-series split and its database uniqueness model.

## 7. Required verification before any Production rollout

### Role and privilege tests
- Executor role is NOLOGIN, not SUPERUSER, not BYPASSRLS, and not a business-table owner.
- PUBLIC and anon cannot execute the RPC.
- Authenticated users cannot directly read or mutate the operation ledger.
- The executor role has no unneeded DELETE, TRUNCATE, DDL, or unrelated table privileges.
- RLS denies cross-tambon, cross-fund, and cross-member access, including attempts to alter a row's scope.

### JWT and authorization tests
- Missing/invalid JWT and inactive profile are denied.
- Actor identity is always `auth.uid()`, never request payload.
- Permission overrides are resolved using the current active profile.
- Read-only roles cannot write.
- Admin and scoped staff retain only their explicitly authorized capabilities.
- Expense approval, rejection, payment, and separation-of-duties rules are enforced server-side.

### Transaction and concurrency tests
- Same actor/key/payload creates one business row and returns the original response on replay.
- Same actor/key with different payload conflicts.
- Two simultaneous identical requests create one row and one operation result.
- A forced error after business DML rolls back the business row and audit event.
- A forced error after receipt allocation rolls back the counter and receipt row.
- A network interruption after commit can be retried with the same key and returns the committed response.
- A deterministic rejection cannot leave business side effects.
- No committed pending operation remains after a completed or rolled-back request.

### Audit tests
- Payments, expenses, members, donations, member-fund links, and beneficiaries all produce exactly the expected audit events.
- Audit actor, role, changed fields, row hashes, and hash-chain continuity are verified.
- Concurrent writes preserve hash-chain serialization.

## 8. Current decision

Proceed next with an isolated prototype and integration tests for the dedicated executor-role/RLS model only after the remaining role grants, policies, and audit dependencies are mapped. Do not write a Production migration or replace the deployed Edge Function yet.

No Production schema, RLS policy, grant, Auth setting, Edge Function, member record, or financial record was changed during this review.
