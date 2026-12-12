# V99 Personal-data Audit Log Contract

**Status:** preview engineering contract only; no production writes, schema changes, or deployments.
**Branch:** `v99-neon-phase1-preview`
**Reviewed:** 2026-12-11

## 1. Current production facts (read-only inspection)

The existing `public.v67_audit_events` table contains:
- `event_at`, `actor_id`, `actor_role`
- `action`, `entity_type`, `entity_id`, `tambon_id`
- `changed_fields`, `request_id`, `prev_hash`, `event_hash`, `metadata`

The inspected RLS policy is `v67_audit_read`, a SELECT policy for authenticated users whose database-derived profile role is `admin` or `auditor`. No INSERT policy was present in the inspected policy list. Existing row triggers on member/application tables record row mutations; they do not establish that a user viewed or revealed a record.

**Consequence:** do not write audit rows from browser JavaScript, and do not assume the current mutation trigger records reads. The current table is not yet a confirmed ingestion interface for view events.

## 2. Event taxonomy

The preview contract recognizes only these user-intent events:
- `application.view`
- `application.idcard.reveal`
- `application.export`
- `member.view`
- `member.idcard.reveal`
- `member.export`

An intent may include a UUID entity reference, a request correlation UUID, a controlled UI surface, and controlled field-group labels. It must not include actual field values.

## 3. Trust boundary

A browser event is an untrusted request, not an audit fact. A future server-side ingestion endpoint must:
1. Validate the caller JWT with Supabase Auth.
2. Derive `actor_id` from the authenticated user; never accept it from request JSON.
3. Load the active profile and derive `actor_role` and `tambon_id` server-side.
4. Re-check authorization for the specific record and requested action before accepting the event.
5. Set `event_at` on the server.
6. Validate entity/action pairing, request size, rate limits, and allowed metadata.
7. Append using a database-controlled path that preserves the existing event hash chain; never let the browser supply `prev_hash` or `event_hash`.
8. Return only a minimal acknowledgement; never return other audit records.

The endpoint must not use a service-role key to bypass record-level RLS unless a separately reviewed design proves it necessary and constrains it. Prefer caller-JWT authorization and a narrowly scoped database function with explicit grants.

## 4. Data minimization

Never put any of the following in audit metadata or logs:
- Thai national ID values, ID hashes, ciphertext, or last-four values
- Names, dates of birth, phone numbers, email, addresses
- Health answers, beneficiary values, payment details
- Document bytes, data URLs, signatures, passwords, access tokens
- Free-text notes or serialized request/response bodies

Allowed metadata is limited to a controlled `surface` and a short allowlist of field-group labels (for example `identity`, `contact`, `address`, `beneficiary`, `health`, `membership`). The group label indicates a category was accessed; it does not contain its value.

## 5. Read access and retention

- Audit browsing remains limited to `admin` and `auditor` unless a reviewed policy change is approved.
- Audit events are append-only for application roles; no browser update/delete path.
- Retention, export, legal hold, and tamper-evidence verification must be defined before production activation.
- Hash-chain verification must be performed server-side against the exact deployed trigger/function implementation.

## 6. Preview implementation

`src/audit/audit-event-contract.mjs` normalizes only untrusted event intents and drops all actor-supplied and PII fields. It is not connected to the live UI or database and does not create authoritative logs. Unit tests exercise allowlisting, entity/action pairing, invalid identifiers, and PII/unknown-field stripping.

## 7. Activation blockers

- Confirm the deployed trigger/function implementation and hash-chain semantics.
- Design a narrowly scoped server ingestion path; current RLS inspection showed no INSERT policy.
- Test with synthetic accounts/records in an isolated database.
- Verify role/tambon scoping and denied access, rate limiting, replay behavior, and append-only guarantees.
- Approve schema/policy/function rollout explicitly before touching Production.

Until those steps pass, describe this work as a preview contract, not an operational personal-data audit feature.

## 8. Server-side ingestion preview

A fail-closed Edge Function draft now exists at `supabase/functions/v99-audit-ingest/index.ts`. It:
- Requires a caller Bearer JWT and validates it with Supabase Auth.
- Loads the caller's active staff profile using the caller JWT.
- Checks the target entity through the caller-scoped Data API, leaving row visibility to RLS.
- Applies the field-level ID-card permission check for reveal events.
- Enforces an 8 KiB request-body limit and the shared event allowlist.
- Calls only the future database RPC `v99_append_personal_data_audit`; it never inserts directly into the audit table and never uses a service-role key.

**Fail-closed behavior:** the RPC is not present in the inspected production schema. Until a reviewed database implementation exists, this Edge Function returns HTTP 503 (`Audit recording is not configured`) and records nothing. Do not deploy or wire it into the UI yet.

The RPC must be implemented and reviewed separately. It must derive the actor from `auth.uid()`, derive role/tambon from the active database profile, re-check record/action authorization, serialize access to the existing hash chain using the same lock/algorithm contract, and append atomically. It must not accept actor, role, time, previous hash, or event hash from the caller. It also needs explicit grants and a narrowly scoped execution model; a generic SECURITY DEFINER function without equivalent authorization checks is prohibited.
