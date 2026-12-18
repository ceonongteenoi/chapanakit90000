# V101.22 — Member-Fund RLS Scope Contract

## Status

Repository-only security design and static regression baseline. This PR does not change any live policy, schema, data, frontend behavior, or deployment.

No Supabase writes, migrations, RLS/Auth/Storage changes, Edge Function deployments, paid resources, Vercel Preview, Production deployment, or merge.

## Verified current state

### Relevant schema

- `v67_members` stores one person's canonical row and `tambon_id`.
- `v67_funds` stores `tambon_id`, `is_central`, and `is_active`.
- `v67_member_funds` links `member_id` to `fund_id`, has status `active|inactive|ended`, and enforces `UNIQUE(member_id,fund_id)`.
- There is no explicit fund-to-many-tambons mapping table in the inspected core schema.

### Current member-fund policies

The migration `20261129155754_v67_member_funds_policy_tuning.sql` defines INSERT, UPDATE and DELETE policies for Admin or Treasurer based only on `private.v67_profile_role()`.

These policies do not require:
- an active profile check independent of the role helper's current behavior;
- an effective permission such as `members.update`;
- member tambon scope;
- fund tambon / central-fund scope;
- an active fund;
- immutable member/fund identity during ordinary status updates.

The earlier SELECT policy also grants broad reads to Treasurer, Executive and Auditor by role.

### Related permission behavior

The current `private.v67_has_permission(text)` implementation treats Admin as always permitted before checking overrides. Other roles use explicit true/false overrides or role defaults. The member-fund write policies do not call this effective permission function at all.

## Target authorization model

A member-fund relationship write must be authorized against both the person and the selected fund, not only the caller's role.

### Actor

1. Require `auth.uid()` and an active `v67_profiles` row.
2. Resolve role and effective permission server-side at command execution.
3. Admin retains cross-tambon operational authority, with immutable audit evidence.
4. Treasurer must have an explicit effective permission for the action. A role label alone is insufficient.
5. No browser-supplied role, tambon, permission, or actor ID is trusted.

### Member scope

For a non-Admin actor, the member's canonical `v67_members.tambon_id` must match the actor's assigned tambon unless a separately approved cross-tambon grant exists.

### Fund scope

Do not infer a fund's coverage solely from its display name or from the member's tambon.

The current `v67_funds` schema has one `tambon_id` plus `is_central`; it does not encode an explicit list of all tambons covered by a central fund. Before implementing a policy, select one authoritative model:

- **Explicit mapping (preferred for extensibility):** a normalized fund-to-tambon scope relation, with reviewed rows for every covered tambon; or
- **Constrained central-fund rule:** a database-owned, explicit rule for the exact four approved tambons, with validation that a central fund cannot silently gain additional coverage.

A fund-specific scope must be checked together with member scope. A Treasurer assigned to Tambon A must not attach a member from Tambon B to a local fund for Tambon B merely by changing the submitted `fund_id`.

The welfare fund remains collection-only. Its fund scope may govern collection records but must not create a membership or application entitlement.

### Operation-specific rules

| Operation | Target rule |
|---|---|
| Read relationship | Require effective read permission and permitted member/fund scope; self-service member reads only own relationship |
| Insert relationship | Require effective member/fund assignment permission, active fund, member scope, fund coverage and no existing pair |
| Update status | Require effective update permission and scope for both old and new row; ordinary update cannot change `member_id` or `fund_id` |
| Rejoin | Reactivate the existing unique pair with explicit authorization and audit; do not insert a second row |
| End membership | Use an audited status transition; retain relationship history |
| Delete | Do not expose routine hard-delete to Treasurer; use an audited correction/reversal or Admin-controlled exceptional workflow |

## Database implementation requirements

- Prefer a narrowly scoped database command that accepts member ID, fund ID, requested action and expected version/status; derive actor identity from `auth.uid()`.
- Validate member and fund rows under row locks in the same transaction as the relationship write.
- Verify active fund and explicit fund-to-tambon coverage.
- Enforce `UNIQUE(member_id,fund_id)` as the final concurrent duplicate guard.
- For UPDATE, verify both the old relationship and requested new values; prevent moving a relationship across members/funds through a status-update path.
- Use an audit event for insert, status change, reactivation and exceptional correction.
- Avoid broad `FOR ALL` policies where distinct SELECT/INSERT/UPDATE/DELETE rules are required.
- If helper functions use `SECURITY DEFINER`, keep them in the non-exposed private schema, pin `search_path`, revoke unnecessary execution grants, and validate actor/profile inside the function. Do not use definer rights as a shortcut around RLS.
- Test under actual authenticated role JWTs, not only SQL editor/service-role context.

## Required policy decisions before migration

1. Confirm exact tambons covered by each central fund.
2. Confirm whether any Treasurer may manage all funds in an assigned tambon or only assigned fund IDs.
3. Confirm whether the welfare fund is local or central for collection access; this does not change its collection-only status.
4. Confirm who may reactivate an ended membership and whether an approval request is required.
5. Confirm whether exceptional deletion is ever allowed; default is no hard delete.

## Regression test matrix

- Admin can manage relationships across all approved tambons/funds and every action is audited.
- Treasurer with correct permission can manage a member in own tambon and a fund explicitly covering that tambon.
- Treasurer cannot manage a member in another tambon.
- Treasurer cannot attach a local fund outside its scope.
- Treasurer cannot exploit `is_central=true` to access an unlisted tambon.
- Treasurer without effective permission is denied even if the role is Treasurer.
- Inactive profile is denied.
- Update cannot change `member_id` or `fund_id` through a status-only command.
- Concurrent duplicate insert results in one relationship only.
- Ended membership reactivation updates the same row and creates audit evidence.
- Welfare fund collection does not create a member-fund link or application.

## Release gate

Do not deploy a replacement policy until fund coverage is explicit, role/permission decisions are approved, and integration tests pass for Admin, Treasurer, Registrar, Collector, Auditor and Member contexts. Existing production policies are not changed by this PR.
