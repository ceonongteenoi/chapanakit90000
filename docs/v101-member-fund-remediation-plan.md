# V101 Member-Fund Relationship Remediation Plan

Status: design-only follow-up to PR #151. No executable migration, Supabase write, schema change, RLS change, Edge Function deployment, merge, or Vercel deployment is included.

## 1. Evidence and current gaps

The disposable PostgreSQL runtime suite on PR #151 reproduced three current-policy gaps:

1. A same-tambon Treasurer can change a relationship's `member_id` through ordinary UPDATE.
2. A Treasurer can create a relationship to an inactive local fund.
3. A scoped Treasurer can hard-delete an in-scope relationship, and the reviewed migration slice has no row-audit trigger on `v67_member_funds`.

The table has a unique `(member_id, fund_id)` constraint, but that does not prevent reassignment of an existing row. The table also has `ON DELETE CASCADE` from members, so parent-member deletion must be included in the eventual audit and authorization test matrix.

## 2. Target policy (preserve current tambon/fund scope)

- Keep the current Treasurer scope: same tambon and non-central funds only.
- Keep central-fund relationship management Admin-only; this plan does not broaden Treasurer access.
- Keep Admin cross-tambon authority, but do not equate it with unaudited direct mutation.
- Keep the unique member/fund pair. Rejoin/reactivation updates the existing row rather than inserting a duplicate.
- Do not change application, payment, donation, or welfare-fund workflows as part of this remediation.

## 2.1 Verified application write boundary

The repository's `supabase/functions/v70-sync/index.ts` contains the `member_fund` entity contract:

- INSERT allowlist: `member_id`, `fund_id`, `status`, `joined_at`; missing status defaults to `active`.
- UPDATE allowlist: `status`, `joined_at` only. The Sync payload validator does not expose `member_id` or `fund_id` as ordinary update fields.
- DELETE is disabled for this entity (`deleteAllowed: false`).
- The business-table request uses a Supabase client carrying the caller's JWT. The service-role client writes the separate `v70_sync_operations` ledger; it is not the business-table writer in this code path.

Consequences:
- The three reproduced gaps are not all equally reachable through the generic Sync interface. Identity reassignment and hard delete are blocked by the current Sync allowlist, but remain possible through direct authenticated PostgREST because the database still grants table-level UPDATE/DELETE and its RLS policy permits those operations.
- Inactive-fund insertion remains exposed through Sync and direct PostgREST: the Sync insert allowlist defaults status but does not independently verify `v67_funds.is_active`, and the current database INSERT policy does not check it.
- The missing row-audit trigger affects the authenticated Sync business write as well as direct API writes.

The audit helper derives its actor from `auth.uid()`; the existing Sync business write carries the caller JWT, so this path has an authenticated actor available. Before adding the trigger, finish a repository-wide caller inventory and verify no other service-role or background writer mutates this table. Do not confuse the service-role operation-ledger call with the business write.

## 3. Proposed database controls

### 3.1 Relationship identity

- Revoke table-level `UPDATE` from `authenticated`.
- Grant ordinary column-level updates only to approved lifecycle fields (`status`, `joined_at`), subject to the existing RLS policies.
- Add a database trigger that rejects changes to `member_id` and `fund_id` through ordinary updates, even if a future grant is accidentally widened.
- Identity correction or transfer must use a separately designed Admin command with a reason, actor attribution, idempotency, and append-only evidence. Do not create a client-settable GUC bypass.

The ordinary update boundary should apply to Admin sessions too. Admin corrections remain possible through a dedicated audited command; they must not be implemented as an unrestricted direct UPDATE exception.

### 3.2 Fund lifecycle

- Every new relationship INSERT must reference an active fund, regardless of caller role.
- Transitioning an existing relationship to `active` must require that its linked fund is active.
- Existing relationships to a fund that later becomes inactive must remain readable and must still be closable (`inactive` or `ended`).
- Do not apply an unconditional active-fund check to every UPDATE; that would trap historical relationships and prevent closure.
- Preserve existing tambon and non-central-fund checks. Admin retains its current cross-tambon scope.

### 3.3 Deletion and audit

- Revoke ordinary authenticated `DELETE` on `v67_member_funds` and remove its ordinary DELETE policy.
- Routine suspension, departure, and correction use lifecycle status changes.
- Add the existing `private.v67_audit_row()` trigger to relationship INSERT/UPDATE/DELETE, and verify that actor, action, entity id, and changed fields are recorded in the same transaction.
- Audit records must roll back when the relationship mutation rolls back.
- The table's parent FK uses `ON DELETE CASCADE`; tests must verify what happens when an authorized parent-member deletion cascades to a relationship.

### 3.4 Actor attribution is a release blocker

The existing audit helper reads `auth.uid()`. A service-role operation can have no authenticated user identity and therefore may create an unattributed event unless it is explicitly prevented or the caller contract is redesigned.

Before adding the audit trigger, inventory every application, Sync, RPC, and service-role caller that can write `v67_member_funds`. The chosen design must either:
- require a non-null authenticated actor for every permitted mutation; or
- route service-role mutations through a trusted command that carries a verified initiating actor and records it without trusting caller-supplied identity.

Do not silently accept `actor_id = null` for relationship mutations. Do not add a client-settable actor GUC.

## 4. Required disposable-PostgreSQL and API tests

1. Treasurer and Admin ordinary sessions cannot change `member_id` or `fund_id`.
2. A same-tambon Treasurer can perform an allowed status-only transition.
3. Cross-tambon and central-fund Treasurer operations remain denied.
4. New relationship INSERT against an inactive fund fails for both Admin and Treasurer.
5. Existing relationship can be ended/inactivated after its fund becomes inactive.
6. Reactivation against an inactive fund fails; reactivation against an active fund succeeds.
7. Ordinary authenticated hard DELETE fails for all roles.
8. Parent-member deletion/cascade behavior is explicitly tested and audited.
9. INSERT and UPDATE produce attributed audit events with the expected changed fields.
10. Audit event and relationship mutation roll back together on a forced exception.
11. Direct PostgREST attempts cannot bypass the column grants, RLS, or trigger protections.
12. Concurrent/retried lifecycle commands do not create duplicate relationship rows or duplicate audit effects.

## 5. Implementation gates

This design is not ready to become a production migration until all of the following are resolved:

- Complete read-only inventory of all member-fund write callers, especially service-role Sync/RPC paths.
- An approved Admin identity-correction/transfer command contract, including reason and audit evidence.
- A verified audit actor propagation design for every permitted writer.
- Runtime tests for the full migration and direct API boundary.
- Confirmation that central-fund relationship management remains Admin-only (the current policy), or a separately approved change.
- Review of member deletion and FK cascade behavior.

## 6. Deployment boundary

This branch is documentation-only. It does not authorize applying SQL to the connected Supabase project. Keep all production writes disabled until the implementation has passed isolated tests and the user explicitly approves the migration and deployment steps.
