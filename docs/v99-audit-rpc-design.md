# V99 Personal-data Audit RPC Design — Review Only

**Status:** design specification only; not executable SQL and not deployed  
**Branch:** `v99-neon-phase1-preview`  
**Reviewed:** 2026-12-11  
**Database inspection:** Supabase Production catalog only; read-only

## 1. Decision

Do not implement or deploy the append RPC yet. The existing audit chain can be extended in principle, but a SECURITY DEFINER RPC is a privileged write boundary. There is no isolated database in which to prove its authorization, locking, replay, and failure behavior. This document records the verified contract and test requirements; it is not a migration.

## 2. Verified deployed chain behavior

Read-only inspection of Production established:

- `private.v67_audit_row()` is a SECURITY DEFINER trigger function with an empty search_path.
- It acquires transaction-scoped advisory lock `pg_advisory_xact_lock(hashtext('v67_audit_chain'))`.
- While holding that lock, it reads the latest `event_hash` ordered by descending `id`, falling back to `GENESIS`.
- It creates a SHA-256 digest using the exact UTF-8 input contract:

  `prev_hash | event_at::text | actor_id-or-SYSTEM | actor_role | action | table_name | entity_id | sorted_changed_fields_joined_by_pipe`

- It appends to `public.v67_audit_events`; a separate BEFORE UPDATE OR DELETE trigger rejects mutation of existing audit rows.
- Member and application row triggers both call this same function. The same global advisory lock therefore serializes their chain appends.
- The audit table has a `request_id` column, but the existing row-mutation trigger does not populate it.
- The current audit SELECT policy is restricted to active-profile roles `admin` and `auditor`. The inspected policies do not include an INSERT policy for authenticated users.
- `private.v67_profile_role()`, `private.v67_profile_tambon()`, and `private.v67_has_permission(text)` derive values from the active `v67_profiles` row selected by `auth.uid()`. The permission helper honors explicit true/false overrides before role defaults.

## 3. Critical implementation constraints

A future RPC must:

1. Require a non-null `auth.uid()` and an active profile; reject anonymous, inactive, and missing-profile callers.
2. Derive actor UUID, role, and tambon exclusively from trusted database state. Never accept these values from the Edge Function payload.
3. Re-check the entity/action authorization inside the database transaction. Do not rely only on an earlier Edge Function read because authorization or row scope could change between the check and append.
4. Use the same advisory lock key as the existing trigger, then read the latest event hash only after acquiring the lock.
5. Append within the same transaction, with server-generated timestamp, previous hash, and event hash. Do not accept any of those values from the caller.
6. Use the same SHA-256 serialization contract as the deployed trigger, including delimiter order, timestamp text representation, actor fallback, action, entity type, entity ID, and changed-field serialization. A different serialization would silently fork the chain.
7. Set `changed_fields` to an empty array for access events; use `action` to distinguish the event, and use only controlled category labels in `metadata`.
8. Populate `request_id` with a validated request UUID and make replay behavior deterministic.
9. Return only a minimal acknowledgement; never return audit history or protected row data.
10. Be executable only by the intended application role through an explicit narrow GRANT. Revoke default PUBLIC execution. The Edge Function must not use the service-role key.

## 4. Authorization matrix to implement and verify

The current table RLS is the baseline, not a replacement for RPC checks:

| Event | Required permission | Row scope |
|---|---|---|
| `application.view` | `applications.read` | Match current application SELECT policy: admin/executive/auditor broad; otherwise matching profile tambon |
| `application.idcard.reveal` | `applications.idcard.read` | Must also satisfy application row visibility and explicit field-level permission |
| `application.export` | `applications.read` plus a separately approved export permission if introduced | Every exported row must be individually authorized |
| `member.view` | `members.read` | Match current member SELECT policy, including self-member row exception |
| `member.idcard.reveal` | `members.idcard.read` | Must also satisfy member row visibility and explicit field-level permission |
| `member.export` | `members.read` plus a separately approved export permission if introduced | Every exported row must be individually authorized |

Important: current RLS policy expressions are not identical for members and applications. In particular, a member may read their own member row, while the application policy has no equivalent self-row exception. The RPC must not broaden either policy. The existing permission helper defaults do not include the proposed ID-card reveal permission for any role, so the RPC must honor explicit overrides and must not silently invent a default grant. Align this behavior with the filtered-read Edge Function before any activation.

For export events, a single entity UUID may be insufficient to describe a multi-row export. Do not log a list of personal identifiers or raw row IDs in metadata. Before activation, choose a privacy-preserving export-batch reference and define how every row's authorization is proven. Until then, keep export events disabled or reject them.

## 5. Idempotency, replay, and concurrency

- Treat `request_id` as an idempotency key scoped to the authenticated actor and event.
- Under the same chain advisory lock, check for an existing matching request key before appending.
- Same actor + request ID + same canonical event payload: return the prior acknowledgement without appending a second event.
- Same actor + request ID + different canonical payload: return a conflict; do not append.
- Reject malformed or missing request IDs for endpoints that promise retry-safe delivery.
- Add per-actor rate limits. A database-side limit or a trusted gateway limit must be tested; client-only throttling is insufficient.
- Verify that simultaneous calls from multiple actors serialize correctly and that a failed transaction leaves no partial chain entry.

Do not add a unique index or alter the table until existing duplicate `request_id` values and the intended uniqueness scope have been inspected in an isolated environment. Existing mutation-trigger rows currently leave request_id null.

## 6. Hash-chain integrity and append-only controls

The append routine must share the exact lock key with `private.v67_audit_row()`; using a second lock creates a race between mutation and access events. It must fetch the previous hash after locking and calculate the new hash before insert. The existing immutable-row trigger must remain active.

Before production, implement an independent verifier that walks the chain in ID order and recomputes each digest using the exact deployed serialization. Test mixed sequences of member mutations, application mutations, and access events. Verify that concurrent transactions cannot create two events with the same predecessor.

The current schema has a single global chain across these entity types. Do not partition the chain or change its lock strategy as part of this feature.

## 7. Privacy and event payload

Allowed fields are limited to:
- action from the fixed event taxonomy;
- entity type and a UUID for a single authorized entity;
- request correlation UUID;
- controlled UI surface;
- controlled field-group labels.

Never store names, full national IDs, ID hashes/ciphertext/last-four, dates of birth, phone numbers, addresses, health answers, beneficiary values, payment data, document bytes, signatures, credentials, access tokens, or arbitrary free text in audit metadata.

Do not log raw request/response bodies. For exports, avoid recording row lists or query filters that can reveal personal data.

## 8. Deployment and test gates

Because no isolated staging database is available, the next work must remain source/docs/unit-test only. Before any SQL migration or RPC deployment, create or provision an isolated database and use synthetic users and records.

Required integration tests:
- no JWT, invalid JWT, expired JWT, inactive profile, and missing profile;
- each supported role and explicit permission override true/false;
- same-tambon, cross-tambon, and self-member access;
- application and member RLS parity, including denied records;
- ID-card reveal denied by default and allowed only by explicit permission;
- export denied until its batch authorization contract is implemented;
- forged actor, role, tambon, timestamp, previous hash, and event hash are ignored/rejected;
- request replay with same and conflicting payloads;
- rate-limit enforcement;
- concurrent audit RPCs mixed with member/application trigger writes;
- transaction rollback, immutable-row protection, and full chain verification.

## 9. Current rollout state

- Edge Function source `supabase/functions/v99-audit-ingest/index.ts` remains fail-closed because the RPC is absent.
- The endpoint is not deployed and is not wired to the UI.
- No RPC, migration, RLS change, or Production record change was made.
- PR #25 must remain Draft and unmerged until an isolated integration test environment and explicit approval exist.
