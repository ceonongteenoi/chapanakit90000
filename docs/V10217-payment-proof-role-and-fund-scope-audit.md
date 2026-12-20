# V102.17 — Payment Proof Role and Fund-Scope Authorization Audit

## Status

Read-only source audit and design findings only. This document does not implement payment-proof storage, change database schema or RLS, change Storage policies, read Production rows or proof objects, deploy an Edge Function, create a Preview deployment, or alter Production.

## Sources reviewed

- `supabase/migrations/20261129150434_v67_core_schema_and_rls.sql`
- `supabase/functions/v70-sync/index.ts`
- Existing V102.10–V102.16 payment-proof design and compatibility records.

## Verified authorization behavior

### Profile and permission model

- `v67_profiles` stores one `app_role`, one nullable `tambon_id`, one nullable `member_id`, and JSON `permission_overrides`.
- The role set includes Admin, Executive, Treasurer, Registrar, Collector, Auditor, and Member.
- `private.v67_has_permission(key)` uses an explicit override when present; otherwise it falls back to role defaults.
- There is no fund-assignment relation or fund-scoped permission input in the reviewed core profile schema or helper function.

### Payment-row RLS

- Payment SELECT allows Admin, Executive, and Auditor through a role branch without a tambon or fund predicate.
- Other staff with `payments.read` are constrained through the payment's member tambon to the profile tambon; Admin is exempt from that tambon comparison.
- A member can read a payment row when its `member_id` equals the profile's `member_id`.
- Payment INSERT requires `payments.create` and a member in the actor's tambon; Admin is exempt from the tambon comparison.
- Payment UPDATE is restricted to Admin or Treasurer plus `payments.update`; the policy does not add a fund-assignment predicate.
- The Treasurer role default includes `payments.read/create/update`, but the profile model has only a tambon scope, not an assigned-fund scope.

### V70 Sync behavior

- V70 authenticates the JWT, loads the active profile, validates a strict payment payload allowlist, and performs the payment write through a user-scoped Supabase client carrying the actor JWT. The database RLS remains the write authorization boundary.
- V70 does not add a fund assignment check before payment writes.
- The payment insert allowlist does not accept proof metadata, Storage paths, proof IDs, or a client-supplied legacy payment key.
- V70 is therefore not a payment-proof authorization endpoint and must not be extended by simply accepting a browser-provided object path.

### Existing document policy is not a safe substitute

- The current document read policy gives Admin, Executive, and Auditor broad read access, plus a member-own-parent branch.
- Document insert allows Admin, Registrar, and Treasurer.
- The document table has no payment parent and its parent CHECK supports only member, application, or claim.
- Inheriting document policy for payment proofs would silently grant broad Executive/Auditor access and would not establish payment/fund/tambon ownership.

## Findings and implications

1. **Executive/Auditor global payment-row visibility is real in the current migration.** It is unconditional within the payment SELECT policy's role branch. It is not currently controlled by `permission_overrides` for that branch. Whether this should extend to sensitive proof files is a separate business decision; do not assume that it does.
2. **Treasurer is not currently fund-assignment scoped at the database policy layer.** The existing model can constrain by tambon for payment SELECT/INSERT, but cannot prove which fund(s) a Treasurer is assigned to. A proof endpoint cannot safely claim fund-level isolation until an authoritative fund assignment source is identified or designed.
3. **Payment UPDATE has no member/tambon/fund row predicate beyond role and permission.** The current policy grants Admin/Treasurer update access according to role and permission. A proof replace/quarantine operation must use its own explicit server-side authorization and audit rules rather than infer authority from generic payment UPDATE.
4. **Member-own-payment row access does not authorize proof self-service.** A separate explicit decision and proof-specific endpoint policy are required.
5. **Storage authorization must be tied to the canonical payment UUID and a server-resolved proof association.** Never authorize from receipt number, legacy ID, filename, client-supplied Storage path, or a frontend capability flag.

## Proposed proof-specific policy baseline

- Admin: cross-tambon and cross-fund proof administration, with mandatory reason and audit record for exceptional cross-scope actions.
- Executive and Auditor: do not grant global proof read merely because current payment-row SELECT is broad. Keep denied by default until the business owner explicitly approves a proof-read scope.
- Treasurer: proof read/upload/replace only after an authoritative assigned-fund scope is established and a proof-specific capability is granted; tambon scope alone is insufficient to claim fund assignment.
- Collector: scoped proof read only by default; upload/replace remains disabled until explicitly approved and separately granted.
- Registrar and Reviewer: denied by default. (Reviewer is not a role in the current V67 enum; any future role must be explicitly added and tested.)
- Member: own-payment proof access disabled until self-service is explicitly approved.
- Service role: trusted server only; never expose service credentials or direct client access.

## Required implementation gates

1. Resolve whether Executive and Auditor should have global, tambon-scoped, or no proof-read access.
2. Identify or design the authoritative Treasurer fund-assignment model and its lifecycle (including central funds).
3. Decide Collector upload/replace and member self-service access explicitly.
4. Keep one active proof per payment with immutable retained versions unless the business owner chooses otherwise.
5. Specify accepted formats, byte limits, retention after void/refund, replacement reason, quarantine, and restore rules.
6. Implement a trusted server endpoint that resolves payment and fund/member/tambon relationships from canonical database IDs, applies proof-specific authorization, validates file bytes, and writes an audit event.
7. Test RLS and Storage behavior with real JWT roles in an isolated Supabase-compatible environment. Disposable PostgreSQL policy prototypes alone cannot establish Storage object authorization or signed URL behavior.

## Verification boundary

The reviewed files establish the source behavior described above. They do not establish the current Production database catalog, deployed Edge Function version, current Storage policies/configuration, actual profile assignments, or the contents/existence of legacy proof objects. No Production data or object inventory was accessed.

## Decision

**Production rollout remains NO-GO.** The next safe step is to settle proof-specific role and fund-scope decisions, then implement and test the server boundary in an isolated environment. No Merge, Preview, or Deploy is requested by this document.
