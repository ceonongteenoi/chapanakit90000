# V103.79 — Fund authorization and atomic replay contract

Status: implementation specification on an isolated test branch. This document does not change a migration, database, Edge Function, Auth/RLS policy, secret, or deployment.

## Scope

Close the two gaps found in the V103.78 database-side PII prototype before that prototype can be considered for integration:

1. A submitted application must reference only canonical, eligible funds that the authenticated actor may use.
2. A repeated request must return its original result for the same actor and request ID when the canonical payload is identical; reuse of that request ID with a different payload must fail deterministically.

This is a test contract, not a declaration that either behavior is implemented in the live submission path.

## 1. Canonical fund authorization

The database transaction must resolve every supplied fund UUID against the canonical fund table. Never authorize from a client-supplied fund name, tambon label, legacy display text, or an inferred relationship.

Required checks, in this order:

- Reject an empty fund list, null UUID, duplicate UUID, and any UUID that does not resolve to exactly one canonical fund.
- Reject inactive funds.
- Reject funds where application intake is disabled (including money-collection-only funds).
- Reject a local fund whose canonical tambon differs from the application's selected tambon.
- Permit a central fund only under the established Admin/Registrar application-submit policy; do not treat a null tambon as a wildcard for local funds.
- Enforce actor role and active status from the server-side profile, never from request JSON.
- Keep Treasurer operational scope separate: Treasurer fund access requires an active assignment to that exact fund and must not imply central-fund access or permission to submit applications when the role contract does not grant it.
- Apply all checks inside the same transaction that writes the application and fund links. A preflight check in the browser or Edge Function is not an authorization boundary.

### Minimum negative/positive cases

| Actor / fund condition | Expected result |
|---|---|
| Active Admin + active application-accepting local fund | Allow |
| Active Admin/Registrar + eligible central fund | Allow under the established central-fund policy |
| Registrar + local fund in another tambon | Deny |
| Registrar + unknown fund UUID | Deny |
| Any submitter + inactive fund | Deny |
| Any submitter + collection-only / application intake disabled | Deny |
| Inactive profile, missing profile, or unsupported role | Deny |
| Treasurer without an active exact-fund assignment | Deny |
| Treasurer assigned to a local fund but calling application-submit outside the role contract | Deny |
| Duplicate UUID in one request | Reject as malformed input |

The four operational tambons and central-fund designation must come from canonical database rows. Tests must seed isolated synthetic UUIDs and must not depend on production rows.

## 2. Atomic request replay

Use the established V103.69 request ledger semantics rather than relying on a unique constraint alone.

The idempotency identity is (actor_id, request_id). The canonical payload fingerprint must cover every value that can change the outcome, including applicant fields, selected tambon, sorted canonical fund UUIDs, and relevant consent/acknowledgement fields. It must exclude transport-only values and must not contain plaintext identity in a persisted diagnostic or replay row.

Within one database transaction:

1. Authenticate actor from auth.uid() and validate request shape.
2. Canonicalize the request and compute its fingerprint server-side.
3. Acquire a transaction-scoped lock for the actor/request pair.
4. If a completed ledger row exists with the same fingerprint, return its stored application/result identifiers without creating another application.
5. If the pair exists with a different fingerprint, raise a stable conflict error.
6. If no row exists, reserve the request, validate actor and funds, create the application and fund links, persist lookup tokens, then persist the replay result.
7. Commit all writes together. Any failure must roll back the reservation, application, links, tokens, and replay result.

Do not return a generic unique-violation error for an identical retry. Do not allow a pending/reserved row to be mistaken for a completed request. Concurrent identical requests must converge on one application and the same result; concurrent conflicting payloads must produce one winner and one conflict.

## 3. Required PostgreSQL integration tests

Use disposable PostgreSQL and independent database sessions for concurrency tests. Unit tests or source-string assertions are not substitutes.

- Unknown fund, inactive fund, collection-only fund, wrong-tambon fund, and unauthorized actor are denied.
- Eligible local fund and policy-approved central fund are accepted.
- Treasurer exact-fund assignment is required for fund-scoped actions and does not widen submit privileges.
- Identical (actor, request) + identical canonical payload returns the same application/result twice; row counts remain one.
- Same (actor, request) + changed applicant field, tambon, fund set, consent, or acknowledgement returns a conflict; no second application is created.
- Two sessions submit the same request concurrently: exactly one application is created and both callers receive the same result.
- Two sessions submit the same request ID with different payloads: one result is committed and the other receives a conflict.
- A forced failure after reservation leaves no pending request, application, fund link, lookup token, or replay result.
- Different request IDs for the same person and same fund still hit the existing duplicate-membership/application rule.
- Different funds remain allowed only where the established business rule permits them.

## 4. PII and integration release gates

Even after these tests pass, V103.78 remains a prototype until all of the following are independently verified:

- A cryptographic review selects and documents the encryption envelope and key lifecycle; PGP symmetric encryption must not silently replace the existing AES-256-GCM format.
- Real Supabase Vault access is verified using least privilege, but no secrets are created as part of this test work.
- The live V103.69 submission path no longer persists plaintext identity in applicant_data; all legacy read/write paths and member/beneficiary writers are audited.
- Browser localStorage and response DTOs do not expose full identity beyond the authorized, audited use case.
- Actual Supabase Auth/JWT, PostgREST, Edge Function and PostgreSQL integration tests pass.
- Legacy duplicate lookup remains correct during key rotation and migration.

## Explicit non-actions

This branch contains no Production migration and makes no Supabase changes. It does not create Vault secrets, alter RLS/Auth/Storage, deploy an Edge Function, deploy Vercel, merge to main, or claim Production readiness.
