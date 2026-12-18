# P2 — PII Read Audit Gate

Status: source-only security design. No migration, database write, frontend wiring, Preview, Merge or Deploy has been performed.

Inspection date: 2026-12-17
Production project: `yskgbuytmmwhpdgdvgzz`
Related endpoint: `supabase/functions/application-read`

## Verified Production facts

Catalog-only inspection was used; no application, member, financial or audit-event rows were read.

- `public.v67_audit_events` exists and has the existing hash-chain columns: `prev_hash`, `event_hash`, `actor_id`, `actor_role`, `action`, `entity_type`, `entity_id`, `tambon_id`, `changed_fields`, `request_id`, and `metadata`.
- RLS is enabled on `public.v67_audit_events`.
- The only observed RLS policy for this table is SELECT for `authenticated`; no INSERT policy was found.
- `authenticated` has SELECT only. `service_role` has broad table privileges. Do not give the browser direct INSERT/UPDATE/DELETE privileges.
- A BEFORE UPDATE OR DELETE trigger invokes `private.v67_prevent_audit_mutation()`; audit rows are immutable through those operations.
- Existing `private.v67_audit_row()` is a SECURITY DEFINER trigger function with an empty search_path. It creates INSERT/UPDATE/DELETE row-change events, serializes the hash chain with a transaction-scoped advisory lock, and inserts the event from a business-table trigger. It is not a callable read-audit API and must not be invoked as if it were one.
- Existing audit row trigger behavior is tied to row mutations. A SELECT of applicant data does not fire it.

## Verified application authorization semantics

The Production catalog definitions were inspected directly (definitions only; no user or application rows were read):

- `private.v67_has_permission(text)` is `STABLE SECURITY DEFINER`, owned by `postgres`, with an empty `search_path`. It looks up the caller from `auth.uid()` and requires `v67_profiles.is_active = true`.
- `private.v67_user_has_permission(uuid,text)` has the same role/override decision logic but accepts a user UUID argument. Do not use a client-supplied UUID as an actor identity or as a substitute for `auth.uid()`.
- For non-admin roles, a matching `permission_overrides` key takes precedence over the role default. Exact JSON text `"true"` grants; `"false"` denies; any other value fails closed. If the key is absent, the role default list applies.
- Admin is an explicit unconditional grant in both helper functions; a permission override does not deny an Admin. This matches the standing requirement that Admin can do everything.
- `private.v67_profile_role()` and `private.v67_profile_tambon()` both derive values from the active profile for `auth.uid()`; inactive/missing profiles yield NULL.
- The current Production `v67_applications` SELECT policy is defined by migration `20261217074639_tighten_application_read_to_admin_and_scoped_registrar_20261217.sql`: Admin may read across tambons; Registrar must have an active profile, effective `applications.read=true`, and matching `tambon_id`.
- Executive and Auditor do not have direct application-row SELECT under the current policy. Their role defaults and permission overrides do not bypass this policy.
- The `application-read` handler currently returns a not-ready response for Executive/Auditor rather than pretending a successful empty result. A separate summary-only path would require its own explicit authorization and data projection.

A future PII review RPC must apply the same explicit allowlist: Admin; or Registrar with active profile, effective `applications.read=true`, and same-tambon scope. Never treat the RLS SELECT policy alone as field-level PII authorization. Catalog verification was repeated on 2026-12-18; no application or member rows were read.

## Decision

Do not reuse the existing row-mutation trigger as a PII read logger. Do not insert audit rows directly from browser code. Do not use the service-role key in the browser or to bypass application RLS.

A PII review endpoint remains blocked until a reviewed database design can guarantee both:
1. the application row is read under the caller's real authorization scope; and
2. the corresponding audit event is appended successfully before any PII is returned.

Preferred transaction boundary: a single, narrowly scoped Postgres RPC transaction that performs the RLS-respecting application read and appends a hash-chained `PII_READ` event. The design must preserve caller identity from `auth.uid()`, active-profile state, role and permission-override semantics, and tambon scope. It must not trust actor, role, tambon, purpose, or permission values supplied by the browser. If the implementation uses SECURITY DEFINER anywhere, its exact RLS bypass behavior, owner, fixed empty search_path, fully qualified object references, EXECUTE grants, and manual authorization checks must be reviewed and integration-tested. Never use BYPASSRLS.

If a single-transaction implementation cannot be proven safe, keep the PII review endpoint disabled rather than accept a best-effort or unverified audit trail.


## Verified hash-chain implementation details

The existing `private.v67_audit_row()` implementation was inspected from its catalog definition:

- It takes `pg_advisory_xact_lock(hashtext('v67_audit_chain'))` before reading the previous event.
- The previous hash is the latest `event_hash` ordered by `id DESC`, falling back to `GENESIS`.
- Hash version 2 computes SHA-256 over the UTF-8 concatenation:
  `prev_hash|event_at|actor_id-or-SYSTEM|actor_role|action|table_name|entity_id|sorted_changed_fields|metadata_json_text`.
- It writes `event_at, actor_id, actor_role, action, entity_type, entity_id, tambon_id, changed_fields, prev_hash, event_hash, metadata`.
- The current event table has no observed unique chain-position constraint beyond its primary key; the advisory transaction lock is therefore a critical serialization mechanism shared by every writer.

A PII read event must use the same advisory lock, previous-event ordering, hash version and canonical field serialization. Do not create an independent PII hash chain or a second lock namespace. Do not write applicant data or sensitive values into `changed_fields` or `metadata`.

## Concrete RPC architecture proposal (not implemented)

A future endpoint should be one narrowly scoped Postgres RPC invoked with the user's JWT:

1. The RPC resolves `auth.uid()`, loads the matching active `v67_profiles` row, and derives role, permission overrides and tambon server-side.
2. It authorizes only Admin, or Registrar with effective `applications.read=true` and application/profile tambon equality. Executive/Auditor are deliberately not eligible for PII Review, because the current row-level SELECT policy denies their direct application reads.
3. Because a `SECURITY DEFINER` function owned by a privileged role can bypass ordinary RLS, it must not claim to be RLS-enforced. It must manually enforce every predicate above and select exactly one application by UUID. The function must have an empty `search_path`, fully qualified relations/functions, fixed output columns, no dynamic SQL, and no client-supplied actor/role/tambon.
4. Within the same transaction, it takes the existing chain advisory lock, reads the latest event hash, constructs a fixed `PII_READ` event with no PII values, computes the existing version-2 hash format, and inserts the audit row.
5. It returns only the allowlisted Review DTO after the audit insert succeeds. Any authorization, row lookup, hash, or audit insert error aborts the transaction and returns no PII.
6. EXECUTE is revoked from PUBLIC and granted only to `authenticated`; anon and service-role browser access are not part of this feature. Function owner and grants must be verified before release.

This is a design proposal only. Do not write the migration or deploy the RPC until a disposable Supabase integration test proves SECURITY DEFINER behavior, auth.uid preservation, permission overrides, row scope, hash-chain serialization and fail-closed transaction semantics. The function must not accept arbitrary audit action, metadata, changed_fields or actor attribution from the caller.

## Event contract (no PII values)

Proposed event attributes:
- `action`: `PII_READ`
- `entity_type`: `application`
- `entity_id`: application UUID
- `actor_id` / `actor_role`: resolved server-side from the authenticated active profile
- `tambon_id`: resolved from the authorized application/profile scope, not from client input
- `changed_fields`: fixed allowlisted field-group labels only (for example `identity`, `contact`, `address`, `beneficiary`); never field values
- `request_id`: server-generated correlation identifier
- `metadata`: fixed schema/version, approved purpose code, and outcome metadata only

Never store applicant_data, full/partial ID card values, phone, address, beneficiary names, health details, attachment URLs/data, OCR output, JWTs, API keys, or arbitrary request JSON in audit metadata. Do not include health flags in the first review DTO unless a documented operational requirement and narrower authorization are approved.

## Required verification before implementation

1. Keep the exact Admin-or-scoped-Registrar application SELECT policy and the semantics of `private.v67_has_permission(text)` covered by source regression tests, including allow/deny overrides and inactive-profile behavior.
2. Design a transaction that does not expose PII if audit insertion or hash-chain append fails.
3. Preserve the existing hash-chain serialization lock and event-hash format, or provide a reviewed versioned migration path.
4. Explicitly revoke default PUBLIC EXECUTE on any new function and grant only the minimum required role.
5. Verify function owner, SECURITY INVOKER/DEFINER behavior, fixed search_path, schema exposure, table grants, RLS, and all direct-call paths.
6. Add integration tests against a disposable Supabase project with real JWTs and real Postgres RLS—not only an in-memory fake.
7. Test Admin, Registrar with/without `applications.read`, same/different tambon, inactive profile, Executive, Auditor, permission allow/deny overrides, missing audit append, concurrent hash-chain writes, and unauthorized direct RPC calls.
8. Keep the summary-only endpoint free of applicant_data and do not wire the PII Review DTO until every gate passes.

## Current release boundary

- Summary-only application list handler is source-only and is not deployed or wired to the frontend.
- Review DTO mapper is a pure source mapper, not an authorization boundary.
- No Production schema, policy, grant, function, audit row, Auth record, Edge Function, or business data was changed.
- This PII audit gate has not been implemented as a runtime RPC and has not been deployed or wired to the frontend. The separate Production seed-containment releases V101.14/V101.15 were merged and deployed; they did not change this PII endpoint or the Supabase schema/policies.
