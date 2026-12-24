# V103.76 — PostgreSQL atomic replay and concurrency test

## Purpose

V103.75 specified the application-submit replay contract. V103.76 tests the
transaction and unique-key behavior in a disposable PostgreSQL 17 CI service.
The fixture is synthetic and isolated in schema `v10376_replay_fixture`.

## Tested invariants

- Two concurrent calls with the same request UUID, actor UUID and payload hash
  serialize on the unique replay key.
- Both callers receive the same application UUID.
- Exactly one replay row and exactly one application row are committed.
- Reusing the request UUID with a different actor or payload hash fails with a
  generic `REPLAY_CONFLICT`.
- A forced exception after reservation rolls back the reservation; no orphan
  `reserved` row is committed.

## Important boundary

This is a PostgreSQL transaction fixture, NOT the Production application RPC.
It does not validate Supabase Auth JWTs, V103.73 HMAC signatures, keyring secrets,
RLS policies, application business rules, fund mapping, encryption or Storage.
The fixture function is not a migration and is not deployed.

Production implementation must use a single SQL transaction and must independently
verify the actor and signed envelope inside a trusted database boundary. Never
trust a caller-provided actor UUID or a digest supplied by an Edge Function.
The unique request key must be the concurrency arbiter; reservation, application
insert, fund-link inserts and completion must commit or roll back together.

No Supabase secrets, Production schema/data/RLS/Auth/Storage, Edge Functions,
Vercel Preview, or Production deployment are changed.
