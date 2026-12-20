# V101.22 — Member-Fund RLS Scope Contract

## Status

Repository-only security design and regression baseline. This document does not change any live policy, schema, data, frontend behavior, or deployment.

No Supabase writes, migrations, RLS/Auth/Storage changes, Edge Function deployments, paid resources, Vercel Preview, Production deployment, or merge are included.

## Verified schema

- `v67_members` stores one canonical person row and `tambon_id`.
- `v67_funds` stores `tambon_id`, `is_central`, and `is_active`.
- `v67_member_funds` links `member_id` to `fund_id`, has status `active|inactive|ended`, and enforces `UNIQUE(member_id,fund_id)`.
- The inspected schema has no explicit fund-to-many-tambons mapping table. Central-fund coverage therefore is not represented as a normalized list of covered tambons.

## Actual member-fund policy chain

The initial role-only policies in `20261129155754_v67_member_funds_policy_tuning.sql` are superseded by later migrations. The final reviewed definitions are:

1. `20261201014533_v70_scope_member_funds_reads_by_tambon.sql` — Admin, Executive and Auditor have broad read visibility; a linked member may read their own relationship; Treasurer requires effective `members.read` and both member and non-central fund in the caller's tambon.
2. `20261201023222_v70_enforce_fund_and_levy_write_permissions.sql` — Admin may manage across tambons; Treasurer requires effective `funds.update`, member in caller's tambon, and a non-central fund whose `tambon_id` equals caller's tambon. Both UPDATE `USING` and `WITH CHECK` apply this scope.

Therefore the final migration chain does provide meaningful tambon and non-central fund scope for Treasurer reads/writes. The earlier claim that the final policy remains role-only was incomplete and is corrected here.

## Confirmed remaining gaps

### 1. Same-tambon identity reassignment

The final UPDATE policy checks that the old and new row each point to a member and fund within the Treasurer's tambon. It does not enforce that `member_id` and `fund_id` remain unchanged. A Treasurer can therefore move a relationship to another member/fund within the same tambon through the generic UPDATE path.

Required target: ordinary status updates must keep `member_id` and `fund_id` immutable. Use a narrowly scoped command for lifecycle changes; any relationship correction should be a separately authorized, audited operation.

### 2. Inactive fund assignment

The final INSERT policy verifies the member tambon and a same-tambon non-central fund, but does not require `v67_funds.is_active = true`. A scoped Treasurer can therefore create a relationship to an inactive local fund.

Required target: relationship creation and reactivation must require an active fund. Historical relationships must remain readable according to their lifecycle and retention rules; do not silently rewrite old rows when a fund is deactivated.

### 3. Direct hard delete and missing row audit

The final DELETE policy permits a Treasurer with `funds.update` to delete an in-scope non-central member-fund relationship. The reviewed relation migration does not create a row-audit trigger on `v67_member_funds`.

Required target: routine hard delete must be disabled. Use audited status/end-date transitions and an exceptional correction workflow. Add audit coverage for insert, status change, reactivation and any exceptional correction.

### 4. Central-fund operations

The final Treasurer member-fund policy requires `f.is_central = false` and a matching fund tambon. Central-fund relationship management is therefore Admin-only under this policy chain. The schema does not encode the exact four-tambon coverage of a central fund.

Required decision: confirm whether the four-tambon funeral fund is centrally managed by Admin or whether a Treasurer needs explicitly scoped central-fund capability. Do not silently broaden central-fund access. The welfare fund remains collection-only and must not gain membership/application entitlements.

### 5. Application-to-fund identity

The normalized application row has no authoritative `fund_id` in the inspected core schema and the current Sync application allowlist lacks it. Same-fund duplicate checks and cross-fund warnings must not infer a fund from tambon or display text. Keep application writes disabled until a normalized fund binding and secure identity matching contract are implemented.

## Target authorization model

- Require an authenticated actor and active profile.
- Resolve effective permission server-side; role label alone is insufficient.
- Admin retains broad operational authority, with immutable audit evidence.
- Treasurer access must be scoped to the member and fund, and the same scope must apply to direct API and database-command paths.
- Ordinary relationship status updates must not change `member_id` or `fund_id`.
- Rejoin must reactivate the existing unique pair; do not create a second row.
- End membership through an audited status transition; retain history.
- Welfare fund remains collection-only.

## Required PostgreSQL regression matrix

- Admin reads and manages links across tambons, including central-fund rows.
- Treasurer reads only same-tambon, non-central links.
- Treasurer with effective `funds.update` can change status for an in-scope link.
- Treasurer cannot insert a link for another tambon or central fund.
- Treasurer cannot move a link to another tambon.
- Treasurer cannot change `member_id` or `fund_id` through a status-only update.
- Treasurer cannot hard-delete a member-fund link.
- Every allowed insert/status/rejoin/correction produces attributed audit evidence.
- Inactive profiles and missing effective permissions fail closed.
- Concurrent duplicate insert produces one relationship only.

The runtime smoke suite currently reproduces the same-tambon reassignment and hard-delete gaps on synthetic data. Those are explicit remediation items, not passing security properties.

## Release gate

Do not enable member-fund write paths until the identity reassignment, inactive-fund, and direct-delete gaps are closed, audit coverage is added, and the central-fund operating rule is confirmed. Run the complete role/tambon matrix in an isolated Supabase-compatible environment before any Production migration or Edge Function deployment. Existing Production policies are not changed by this document.


## Remediation implementation contract (draft; not an executable migration)

The following is the target for a separately reviewed migration. It intentionally does not change the live schema or policies in this PR.

### A. Make relationship identity immutable on ordinary API writes

- Revoke table-level `UPDATE` from `authenticated`; grant column-level `UPDATE` only for the lifecycle fields approved for routine operation (currently `status` and `joined_at`).
- Keep `member_id` and `fund_id` out of all ordinary update grants. Add a database guard that rejects changes to either identity column, including accidental future grants.
- Do not create a client-settable GUC bypass. A correction must use a separately authorized, audited administrative command with actor identity taken from the authenticated session, not caller-supplied identity.
- Preserve the unique `(member_id,fund_id)` pair. Rejoin/reactivation updates the existing row; it must not create a second relationship.

### B. Enforce fund lifecycle without trapping historical rows

- New relationship INSERT requires an active, non-central fund in the Treasurer's tambon and an in-scope member. Admin may operate across tambons but cannot bypass audit.
- Reactivation to `active` requires the linked fund to be active.
- If a fund is later deactivated, existing relationships remain readable and can be transitioned to `inactive` or `ended`; do not require the fund to remain active merely to close an existing relationship.
- The final rule must be tested for INSERT, status-only UPDATE, deactivation, and reactivation. A simplistic unconditional `is_active = true` predicate on every UPDATE is not acceptable because it can strand historical rows.

### C. Remove routine hard delete and preserve evidence

- Revoke table-level `DELETE` from `authenticated` and remove the Treasurer DELETE policy. Routine departure, suspension or correction uses an audited lifecycle transition.
- Any exceptional correction/removal must be a separately authorized Admin command, require a reason, preserve the prior relationship and produce immutable audit evidence. Do not add a general-purpose client DELETE route.
- Attach the existing `private.v67_audit_row()` trigger to `v67_member_funds` for INSERT/UPDATE and any privileged exceptional DELETE. Confirm the audit event records actor, entity id and changed fields, and that the event rolls back with the business mutation.
- Ensure the exceptional path still has an attributable actor; a service-role call with `auth.uid() = null` must not silently create unattributed corrections.

### D. Required proof before implementation can be approved

1. Direct PostgREST attempts to update `member_id` or `fund_id` fail for Treasurer and Admin ordinary sessions.
2. Same-tambon status change succeeds; cross-tambon target changes fail.
3. Inactive fund cannot receive a new relationship or be reactivated.
4. Existing relationship to a newly inactive fund can still be ended/inactivated.
5. Authenticated hard delete fails for all ordinary roles.
6. Every insert, lifecycle transition, reactivation and exceptional correction creates an attributed audit event in the same transaction.
7. Failed command rolls back both relationship and audit; retries are idempotent.
8. Admin retains cross-tambon operational authority through the audited command boundary, not by bypassing audit or immutability.

These are design acceptance criteria only. No migration should be generated until the central-fund operating rule, permitted lifecycle transitions, and exceptional correction authority are explicitly approved.


## Branch-only containment update — 2026-12-20

The repository branch now fails closed in the generic `v70-sync` guard for **all** `member_fund` and `beneficiary` operations (insert, update, delete), because the inspected Production trigger inventory does not show row-audit triggers for these relationship tables. It also blocks generic member lifecycle/tambon changes and all application writes pending dedicated workflows.

This is only a source-level containment measure. It does not change deployed Edge Functions, direct PostgREST grants, RLS policies, or service-role writers. In particular, the known direct-table member-fund gaps above remain: identity reassignment within the same tambon, inactive-fund assignment, and hard delete. The beneficiary table's direct-table write scope and delete policy also remain governed by the deployed catalog, not this branch guard.

The stricter source guard temporarily disables legitimate relationship maintenance through this Sync route. Do not re-enable these operations until the database-owned audited workflow, audit trigger coverage, fund-active checks, immutable identity rules, and direct-API tests are implemented. This update does not authorize a Production migration or deployment.
