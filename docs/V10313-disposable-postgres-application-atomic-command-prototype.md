# V103.13 — Disposable PostgreSQL Application Atomic Command Prototype

## Status

A repository-only, disposable PostgreSQL test prototype has been added. It is not a Production migration, does not modify application runtime, and is not wired into the existing GitHub Actions workflow. No CI run has been triggered or observed.

Files:
- `tests/postgres/v10313-application-atomic-command.sql`
- `tests/v10313-application-atomic-command.test.mjs`

The SQL creates and drops only the isolated `v10313_fixture` schema. It uses synthetic identities, applications, funds and actor IDs. It calls the disposable bootstrap's `auth.uid()` shim; it does not validate a real GoTrue JWT.

## Prototype behavior

The fixture command models one narrow `application.submit` operation:

1. Derives actor from `auth.uid()`.
2. Validates an operation key and hashes the canonical request inside the database function.
3. Reserves an actor/key idempotency row and locks it for replay.
4. Locks the application row and checks expected version and draft state.
5. Requires an application-eligible fund; the synthetic collection-only welfare fund is rejected.
6. Acquires a transaction-scoped advisory lock for the synthetic identity/fund pair.
7. Blocks an existing submitted/under-review/approved application in the same fund.
8. Returns only a boolean cross-fund warning when a blocking relationship exists in another fund.
9. Updates application status/version and inserts lifecycle history, audit, outbox and the final command result in the same function transaction.
10. Supports injected failures to assert complete rollback.

The function is fixture-only and intentionally does not represent the final Production function signature, security model, table names, HMAC identity design, assignment checks, RLS policy set or form validation rules.

## SQL assertions included

| Case | Expected result |
|---|---|
| First submit | Application submitted, version increments, one history/audit/outbox/command |
| Same actor/key/same payload replay | Original result; no duplicate side effects |
| Same key/different payload | Idempotency conflict |
| Stale expected version | Conflict; no lifecycle side effects |
| Existing same-fund blocking application | Duplicate blocked |
| Existing other-fund blocking application | Allowed with minimal boolean warning |
| Collection-only welfare fund | Submission rejected |
| Injected failure after history insert | Application, command, history, audit and outbox all rolled back |
| Direct ledger read by authenticated | Denied by grants |
| PUBLIC function execution | Revoked |

## Important limitations

- The SQL prototype has not yet been run in PostgreSQL in this branch. There is no GitHub Actions run for this commit.
- The static Node test checks source-contract markers only; it is not a SQL parser or runtime test.
- The current prototype does not execute concurrent sessions. Advisory locking and the partial unique index are present, but concurrency must be proven with a two-session test.
- The prototype uses synthetic identity tokens, not the approved keyed HMAC derivation or key rotation process.
- It does not test real GoTrue/PostgREST JWT validation, production role defaults/overrides, explicit staff-to-fund assignment, actual application row-audit trigger parity, Storage/evidence association, real form schema, or LINE delivery.
- It does not prove deployed Supabase schema parity or Production security.

## Next test gate

Before claiming the atomic application command is runtime-verified:

1. Run this SQL in the existing disposable PostgreSQL 17 CI service after the repository bootstrap, without connecting to Supabase Production.
2. Add two-session concurrency cases:
   - same actor/key/same payload returns one committed result;
   - same actor/key/different payload has one winner and one conflict;
   - two different keys submitting the same identity/fund produce at most one blocking application.
3. Add injected failures after application update, after history, after audit and before command completion; verify all writes roll back.
4. Add the actual application row-audit trigger and assert audit-chain continuity.
5. Add GoTrue/PostgREST-issued JWT integration for actor and role enforcement.
6. Add explicit fund-assignment and permission-override matrix, then validate actual DTO and evidence-parent boundaries.
7. Only after isolated tests pass, prepare a separately reviewed migration/RPC proposal. No Production change is authorized by these test artifacts.

## Explicit non-actions

- No Production Supabase query, schema, data, RLS, Auth, Storage, secret, RPC or Edge Function change.
- No application runtime or generic Sync allowlist change.
- No member/application data was read or changed.
- No GitHub Actions workflow was changed or triggered.
- No PR, Vercel Preview, Merge or Deploy was created.
