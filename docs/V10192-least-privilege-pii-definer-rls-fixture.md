# V101.92 — Least-privilege PII SECURITY DEFINER and RLS fixture

## Status

A disposable PostgreSQL fixture now tests the execution-role boundary missing from V101.91. It does not modify Supabase migrations, Production schema, live data, or frontend behavior.

## What this fixture verifies

- The SECURITY DEFINER function is owned by a dedicated NOLOGIN, NOSUPERUSER, NOBYPASSRLS role.
- The executor role does not own the protected tables.
- The executor receives only the schema, table, sequence, and digest-function privileges needed by the fixture.
- Protected tables use ENABLE ROW LEVEL SECURITY and FORCE ROW LEVEL SECURITY.
- RLS policies explicitly target the executor role rather than assuming policies targeted to authenticated automatically apply inside SECURITY DEFINER.
- The executor can read only an active actor's profile and an application allowed by Admin or same-tambon Registrar scope.
- Audit insertion is separately constrained to the current actor and PII_READ action.
- PUBLIC cannot execute the RPC; authenticated can invoke it.
- The test confirms allowed same-tambon Registrar access and denial for cross-tambon and inactive profiles.

## Important limits

- The workflow uses the repository's disposable PostgreSQL bootstrap and its test-only `auth.uid()` request-setting shim. It does not validate JWT signatures or run GoTrue/PostgREST.
- The fixture is intentionally narrow and does not prove all seven production roles, every permission override, actual production table grants, or production audit-chain compatibility.
- The synthetic executor role is not yet a reviewed Production role design.
- No migration is created or applied, and no live Supabase object is changed.

## Release gate

Do not deploy a PII RPC or enable frontend PII review from this fixture. Next required evidence is a disposable Supabase integration test with real signed JWTs, GoTrue/PostgREST request context, production-equivalent role/policy/grant semantics, direct RPC denial cases, audit failure rollback, and concurrent audit-chain tests. Keep the live PII review endpoint disabled until those gates pass.
