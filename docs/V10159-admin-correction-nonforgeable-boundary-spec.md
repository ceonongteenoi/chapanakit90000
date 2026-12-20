# V101.59 — Admin Correction Non-forgeable Boundary Specification

## Status and scope

Design specification only. This is not executable SQL, does not authorize a migration, and does not alter deployed code or database state.

- Target branch: `rebuild/parallel-v1-blueprint`
- No Production SQL, RLS, grants, data, Auth, Storage, or Edge Function changes.
- No Vercel Preview, merge, deployment, paid Staging, or external database provisioned.
- The current V101.55 migration remains **NO-GO**.

## 1. Problem statement

Migration V101.54 attaches `private.v67_guard_member_fund_lifecycle()` to `public.v67_member_funds` and also installs the row-audit trigger. V101.55 uses `CREATE OR REPLACE FUNCTION` to replace the guard body while retaining the existing trigger binding. The actual defect is that the replacement identity-change exception trusts caller-settable custom GUCs:

- `app.v67_member_fund_correction`
- `app.v67_member_fund_correction_reason`

An authenticated client must be treated as capable of setting arbitrary custom GUC values. Therefore, neither value is an authorization boundary. Merely moving the same GUC checks into a trigger does not fix the issue.

## 2. Proposed database-owned capability design

Replace the GUC bypass with a one-transaction, one-row, one-use capability stored in a private database table. The capability is created only by the Admin correction SECURITY DEFINER command after it has independently authenticated and authorized the actor.

### 2.1 Private capability table

Proposed relation: `private.v67_member_fund_correction_capabilities`.

Minimum fields:

- transaction identity (prefer the PostgreSQL-version-supported transaction ID type/function);
- backend PID;
- authenticated actor UUID;
- relationship UUID;
- expected old member UUID and fund UUID;
- approved new member UUID and fund UUID;
- command/correlation UUID;
- creation timestamp.

Constraints:

- unique key on transaction identity + backend PID + relationship UUID;
- all identity fields NOT NULL;
- no client-facing RLS policy;
- revoke all table privileges from PUBLIC, anon, and authenticated;
- no client-executable helper that can create or modify capabilities;
- no capability may survive transaction completion.

The exact transaction-ID type/function must be selected against the repository's pinned PostgreSQL/Supabase version before writing SQL. Do not assume a version-specific function without checking the project's database version.

### 2.2 Command boundary

The public RPC remains the only callable correction entry point. Its SECURITY DEFINER body must:

1. Require non-null `auth.uid()`.
2. Resolve the current active profile from the database and require Admin; never trust caller-supplied role or actor values.
3. Validate a meaningful bounded reason.
4. Lock the target relationship row `FOR UPDATE`.
5. Compare both expected old identity fields; stale values return a conflict.
6. Validate target member and fund existence, target-pair uniqueness, and active-fund rules for an active relationship.
7. Enforce the approved tambon/central-fund correction scope. This scope must be explicitly defined; broad Admin authority must not mean an unchecked data move.
8. Insert the one-use capability row using the current transaction identity, backend PID, actor, relationship, old identity and exact target identity.
9. Update only the intended relationship row.
10. Require the BEFORE trigger to consume exactly that capability.
11. Append the reason-bearing command audit event after the row-level audit event, under the existing audit-chain transaction lock.
12. Return only after all mutation and audit writes succeed.

All steps execute in one database transaction. Any error must roll back the capability, relationship mutation, row audit and command audit together.

### 2.3 BEFORE UPDATE trigger

Attach a dedicated trigger to `v67_member_funds` and verify it is enabled.

When `member_id` or `fund_id` changes, the trigger must atomically DELETE ... RETURNING exactly one capability row matching every field:

- current transaction identity;
- current backend PID;
- `auth.uid()`;
- `OLD.id`;
- `OLD.member_id` and `OLD.fund_id`;
- `NEW.member_id` and `NEW.fund_id`.

If no exact row is consumed, reject the update with insufficient privilege. This makes the authorization proof database-owned and one-use; arbitrary custom GUC values have no effect.

The trigger must not trust a caller-settable GUC, request header, JWT user metadata, or caller-provided role. The capability table and trigger function must be inaccessible to authenticated direct calls.

If the capability is consumed but the subsequent update or audit fails, the transaction rollback restores the prior database state; no capability or partial audit event should persist.

### 2.4 Audit trigger

Attach the existing row-audit writer to `v67_member_funds` only after confirming its current schema, ownership, grants, hash format, and compatibility with this table.

Required ordering:

1. BEFORE identity/lifecycle guard;
2. row UPDATE;
3. AFTER row-audit trigger;
4. reason-bearing Admin command event.

The command event must chain to the immediately preceding audit event using the existing advisory-lock protocol. Do not create a second independent chain or alter existing hash semantics without a separate migration and verification plan.

Human-initiated commands must reject null `auth.uid()`. A service-role/system operation needs a separate, explicit attribution contract; the string `SYSTEM` is not a substitute for a human actor.

## 3. Ordinary table permissions

The capability RPC is not a substitute for direct-table privilege hardening.

- Revoke broad authenticated UPDATE and DELETE privileges on `v67_member_funds`.
- Grant only the approved lifecycle columns for ordinary status operations.
- Never grant ordinary update rights to `member_id` or `fund_id`.
- Ensure RLS and grants both enforce the same scope.
- Remove ordinary Treasurer and Admin direct DELETE paths; exceptional corrections must be named commands with audit evidence.
- Test actual table/column grants and policies, not only the Edge Function allowlist.
- Do not use a trigger exception as the only protection if a broad grant permits unrelated sensitive columns to be changed.

## 4. Lifecycle guard rules

The guard must distinguish INSERT, ordinary UPDATE, identity correction, and status transition:

- INSERT: member and fund must exist; fund must be active; Treasurer scope must be same-tambon and non-central; Admin scope follows the approved Admin policy.
- Status-only transition: identity remains unchanged. An existing link may be ended/inactivated even after its fund becomes inactive.
- Reactivation to active: existing unique pair is reused and target fund must be active.
- Identity correction: only the one-use capability described above permits the exact old-to-new identity change.
- DELETE: denied for routine authenticated use.
- Unique `(member_id, fund_id)` remains enforced.
- Duplicate pair conflict is deterministic; no implicit second row.

Allowed status transitions and the meaning of `inactive` versus `ended` remain business decisions. Do not invent those semantics in SQL.

## 5. PostgreSQL test requirements

All tests use synthetic fixtures in a disposable PostgreSQL-compatible environment and execute as the actual database roles wherever possible.

### A. Trigger and capability catalog

- Assert the guard trigger exists on `v67_member_funds`, is enabled, and points to the intended trigger function.
- Assert the row-audit trigger exists, is enabled, and points to the approved audit function.
- Assert authenticated/anon/PUBLIC have no capability-table privileges.
- Assert authenticated cannot execute capability helper functions.
- Assert only the approved correction RPC is executable by authenticated.
- Assert SECURITY DEFINER functions use a pinned empty search_path and schema-qualified object references.

### B. Forgery and direct-write tests

- Treasurer direct identity UPDATE is denied.
- Admin ordinary-session direct identity UPDATE is denied.
- Direct UPDATE remains denied even after setting both legacy GUC values to arbitrary strings.
- Direct UPDATE remains denied when the caller sets the exact strings the old V101.55 code expected.
- Direct INSERT into the capability table is denied.
- Direct UPDATE/DELETE of the capability table is denied.
- Calling a private helper directly is denied.
- An authenticated caller cannot reuse a consumed capability for a second UPDATE.
- A capability with a different actor, transaction, backend, relationship, old identity or target identity is not accepted.
- Direct DELETE of a relationship is denied.

### C. Authorized correction tests

- Active Admin correction succeeds only with exact expected old identity and a valid reason.
- Stale expected identity fails without changing the relationship.
- Duplicate target pair fails without changing the relationship.
- Missing member/fund fails.
- Inactive target fund fails when relationship status is active.
- Scope violations fail.
- Row-level UPDATE audit and reason-bearing command audit both exist and are attributed to the same Admin.
- Command audit references the correct relationship and changed identity fields; PII is not copied into metadata.
- Audit hash chain links the command event to the immediately preceding event.

### D. Atomicity and concurrency

- Force row-audit insertion failure; relationship and capability changes roll back.
- Force command-audit insertion failure; relationship and row-audit changes roll back.
- Two concurrent corrections against the same relationship cannot both succeed on stale expected identity.
- Two concurrent inserts for the same member/fund pair produce one relationship.
- Capability consumption is exactly once.
- Audit-chain lock serializes events without a fork.
- Idempotent retry with same actor/command/key/payload returns the original outcome; key reuse with a different payload conflicts, if idempotency is included in the implemented command contract.

### E. Negative regression

- Existing same-tambon Treasurer scope cannot be widened by this migration.
- Admin retains intended cross-tambon operations through the explicit command, with audit.
- Fund deactivation does not prevent closing a historical link.
- Welfare fund remains collection-only and gains no application/member entitlement.
- No unrelated application, payment, claim, expense, receipt or member PII fields are writable through this correction command.

## 6. Beneficiary work remains separate

Do not combine beneficiary replacement with member-fund identity correction. Beneficiary lifecycle needs its own approved data model, including retained prior records, effective dates/status, replacement linkage, authorization scope and audit behavior. No schema fields are assumed by this document.

## 7. Implementation order

1. Confirm the repository's PostgreSQL/Supabase version and disposable test bootstrap.
2. Build catalog assertions and role-based negative tests first.
3. Implement the private one-use capability table and trigger in a new migration, with no custom-GUC bypass.
4. Add grant/RLS hardening in the same reviewed migration set.
5. Attach and verify row-audit coverage.
6. Implement the Admin command and reason-bearing audit event.
7. Run the full disposable PostgreSQL suite, including forced audit failures and concurrency.
8. Review the generated SQL and test output before requesting any Production approval.

## 8. Release decision

**NO-GO for current V101.55.** This document is a design direction, not proof of correctness or authorization to apply SQL. Do not merge, deploy, create Preview, or change Production. The next implementation must include executable SQL plus tests that demonstrate the capability cannot be forged through authenticated PostgREST sessions.


## 9. V101.60 branch implementation reference

The capability design in this document has been implemented as a branch-only candidate migration at `supabase/migrations/20261220120000_v10160_nonforgeable_member_fund_correction.sql`, with Node source assertions and disposable PostgreSQL SQL assertions. The existing PostgreSQL 17 GitHub Actions workflow has been updated to include these files.

This is not a passing test result. The updated workflow has not yet been run from this branch, and the migration remains unapproved for Production. Review the candidate SQL and workflow output before any merge or deployment.


## 10. Final V101.60 validation update — 2026-12-20

The branch candidate at `supabase/migrations/20261220120000_v10160_nonforgeable_member_fund_correction.sql` was validated in the disposable PostgreSQL 17 workflow attached to draft PR #235.

In addition to the original capability tests, final hardening addresses a target-fund deactivation race:
- The correction RPC locks the target fund row with `FOR SHARE` while validating `is_active`.
- The lifecycle trigger rechecks and locks the fund row with `FOR SHARE` whenever an active relationship changes fund.
- A regression manually seeds an exact capability and proves the trigger still rejects reassignment to an inactive fund.

The final V101.60 PostgreSQL 17 job, migration inventory, source-safety, regression, and role-read policy checks all passed on PR #235. The Supabase Preview check was skipped because preview branches are disabled; no Preview database was created.

This remains a disposable test result only. No Production migration was applied, no real data was used, and draft PR #235 remains unmerged pending explicit approval and independent review.
