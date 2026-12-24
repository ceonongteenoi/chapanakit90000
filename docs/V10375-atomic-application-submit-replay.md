# V103.75 — Atomic application-submit replay protection prototype

## Scope

This is an isolated helper and test contract. It is not wired into the Supabase
Edge Function, SQL RPC, Auth, or Production database.

The helper MUST be called only after the caller has independently verified:
1. the Supabase Auth JWT and its actor UUID;
2. the V103.73 signed envelope using the V103.74 keyring;
3. that the signed actor UUID equals the verified JWT actor UUID.

The helper validates canonical envelope shape and computes SHA-256 over the exact
canonical bytes. A correctly shaped 64-character signature is not proof of HMAC
validity; this module deliberately does not perform authorization or signature
verification.

## Replay key and minimal persisted state

Use the signed `requestId` as a globally unique replay key. Persist only:
- `request_id UUID PRIMARY KEY`
- `actor_id UUID NOT NULL`
- `payload_sha256 BYTEA/TEXT NOT NULL`
- `status` constrained to `reserved` or `completed`
- `application_id UUID NULL`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()`

Do not persist the envelope, applicant JSON, national ID, ciphertext, signature,
or lookup tokens in the replay table. The application record remains governed by
its own privacy and access controls.

## Required Production transaction

The eventual database RPC must perform the following in one transaction:

1. Derive actor identity from `auth.uid()`; never trust a caller-supplied actor.
2. Independently verify signature, expiry, canonical payload, actor, tambon,
   fund scope, and the encrypted-PII envelope inside the trusted database boundary.
3. Compute the payload digest from the exact canonical bytes.
4. Insert a `reserved` row keyed by `request_id`.
5. If the unique key conflicts, lock/read the existing row:
   - same actor + same digest + completed: return the original application ID;
   - different actor or digest: return one generic replay conflict;
   - a committed reserved row: fail closed as an invariant violation.
6. For a new reservation, insert the application and its fund links, then set
   the replay row to completed with the resulting application ID.
7. Commit both application and replay result together.

A unique constraint is the concurrency arbiter. Concurrent identical requests
must serialize on the unique key: after the winner commits, the waiter returns
the same application ID; if the winner rolls back, the waiter may become the
first successful submitter. A reservation must never be committed separately
from the application insert.

## Retention

Keep replay rows at least as long as the maximum accepted envelope lifetime,
clock-skew allowance, and the operational retry window. Do not delete a replay
row while its signed envelope can still be accepted. Define a separate audited
retention policy before implementation.

## Tests and remaining work

Node tests cover canonical fingerprinting, same-request/same-payload retries,
cross-actor reuse, changed-payload reuse, incomplete committed reservations,
invalid envelopes, and completion validation.

Still required before Production:
- SQL RPC implementation and disposable PostgreSQL concurrency tests;
- real Supabase Auth/JWT + Edge Function + database integration tests;
- a reviewed signature-verification boundary that cannot be bypassed by direct
  authenticated RPC calls;
- legacy duplicate-detection dual lookup and audited national-ID encryption
  backfill;
- explicit approval for any Production schema, secrets, or deployment change.

No Supabase secrets, Production schema/data/RLS/Auth/Storage, Edge Functions,
Vercel Preview, or Production deployment are changed by this prototype.
