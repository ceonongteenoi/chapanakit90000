# V103.35 — Local HTTP Staff Role-Transition Contract

## Objective
Extend the loopback-only V103.34 HTTP harness to exercise the staff role-transition command contract at an HTTP boundary. This remains a deterministic local model; it does not connect to Supabase or claim database parity.

## Implemented behavior
- Only a synthetic bearer-token subject determines actor identity; request JSON actor fields are ignored.
- The actor must have exactly one active canonical Admin fixture profile and the explicit `staff.role.transition` capability.
- Target must resolve uniquely; role is allowlisted; active state, reason, idempotency key, and expected version are validated.
- A shared in-process roster lock serializes transitions.
- The last active Admin cannot be demoted or deactivated.
- Profile mutation, idempotency operation result, and audit event are staged together and committed together in the model.
- Exact same actor/key/payload replay returns the prior result without duplicate audit; changed payload or actor conflicts.
- Injected audit failure leaves profile, operation ledger, and audit unchanged.
- Concurrency test sends two Admin self-demotions simultaneously and asserts exactly one succeeds and one active Admin remains.

## Test boundary
The server binds to `127.0.0.1` on an ephemeral port. Fixture tokens are labels, not signed JWTs. State is in-memory and process-local. The lock is a JavaScript promise queue, not PostgreSQL advisory locking. The staged-copy commit models atomicity but is not a Postgres transaction.

## What this does not prove
- No real Supabase Auth, JWT verification, `auth.uid()`, PostgREST, RLS, ACL, SECURITY DEFINER function, SQL transaction, or database concurrency is exercised.
- No Production endpoint or project is contacted.
- It does not validate the actual deployed `v67-user-admin` or legacy Edge Functions.
- It does not prove the proposed command is implemented or deployed.
- Passing tests are a local HTTP contract result only. They are not Production approval.

## Next release gate
A separately approved non-Production Supabase project is still required for direct Edge Function integration tests. The connected account previously exposed only the known Production project `yskgbuytmmwhpdgdvgzz`; do not use it for integration tests. Do not create a project, deploy functions, change schema/ACL/RLS, or alter Auth without explicit user approval.

## Run
```sh
node --test tests/v10335-http-role-transition-contract.test.mjs
```

## Change boundary
Test and documentation files only on an isolated branch. No PR is opened, avoiding Vercel Preview triggers. No Supabase, Production data, Auth, Edge Function, Vercel Preview, Merge, or Deploy action is performed.
