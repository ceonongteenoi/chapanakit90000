# V102.17 — Payment Proof Role and Fund-Scope Authorization Audit

## Status

Read-only source audit and design findings only. No schema/RLS/Storage/Edge Function changes, Production reads or writes, Preview, or deployment.

## Sources reviewed

- `supabase/migrations/20261129150434_v67_core_schema_and_rls.sql`
- `supabase/migrations/20261201011426_v70_scope_payments_claims_member_funds_and_levy_items.sql`
- `supabase/migrations/20261201014533_v70_scope_member_funds_reads_by_tambon.sql`
- `supabase/migrations/20261201023222_v70_enforce_fund_and_levy_write_permissions.sql`
- `supabase/functions/v70-sync/index.ts`
- Existing V102.10–V102.16 payment-proof design and compatibility records.

## Verified authorization behavior

### Profile and permission model

- `v67_profiles` stores one `app_role`, one nullable `tambon_id`, one nullable `member_id`, and JSON `permission_overrides`.
- The role set includes Admin, Executive, Treasurer, Registrar, Collector, Auditor, and Member.
- `private.v67_has_permission(key)` uses an explicit override when present; otherwise it falls back to role defaults.
- The reviewed core profile model has no per-user fund-assignment relation. Fund ownership is represented by `v67_funds.tambon_id` and `is_central`, while the staff profile has a tambon scope.

### Effective payment-row RLS after reviewed migrations

- Payment SELECT in the core migration allows Admin, Executive, and Auditor through a role branch without a tambon or fund predicate. Other staff with `payments.read` are constrained through the payment's member tambon to the profile tambon. A member can read a payment row when its `member_id` equals the profile's `member_id`.
- Payment INSERT requires `payments.create` and a member in the actor's tambon; Admin is exempt from that tambon comparison. The reviewed later migrations do not replace this payment INSERT policy.
- The initial core Payment UPDATE policy allowed Admin/Treasurer with `payments.update` without a row-scope predicate. **That is superseded** by `20261201011426_v70_scope_payments_claims_member_funds_and_levy_items.sql`: the effective Treasurer branch additionally requires the payment's member to belong to the profile tambon. Admin remains cross-tambon.
- The later Treasurer payment UPDATE scope is still **tambon-based, not fund-assignment-based**: it checks the member's tambon but does not join the payment's `fund_id` to an assigned-fund relation or require the fund to be non-central.
- The reviewed fund/member-fund policy migrations scope Treasurer fund writes and member-fund associations using fund tambon and `is_central=false` checks, but do not create a per-user fund-assignment model or change the payment-proof authorization boundary.
- No later reviewed migration removes the broad Executive/Auditor payment SELECT branch.

### V70 Sync behavior

- V70 authenticates the JWT, loads the active profile, validates a strict payment payload allowlist, and performs the payment write through a user-scoped Supabase client carrying the actor JWT. Database RLS remains the write authorization boundary.
- V70 does not independently resolve a Treasurer's assigned funds before payment writes.
- The payment insert allowlist does not accept proof metadata, Storage paths, proof IDs, or a client-supplied legacy payment key.
- V70 is not a payment-proof authorization endpoint and must not be extended by simply accepting a browser-provided object path.

### Existing document policy is not a safe substitute

- The current document read policy gives Admin, Executive, and Auditor broad read access, plus a member-own-parent branch.
- Document insert allows Admin, Registrar, and Treasurer.
- The document table has no payment parent and its parent CHECK supports only member, application, or claim.
- Inheriting document policy for payment proofs would silently grant broad Executive/Auditor access and would not establish payment/fund/tambon ownership.

## Findings and implications

1. **Executive/Auditor global payment-row visibility is present in the reviewed effective source.** It is unconditional within the payment SELECT policy's role branch and is not controlled by `permission_overrides` in that branch. Whether this should extend to sensitive proof files is a separate business decision; do not assume that it does.
2. **Treasurer payment update is tambon-scoped, but not assigned-fund-scoped.** The later V70 migration closes the earlier unscoped Treasurer update gap by requiring the payment member's tambon to match the profile. It does not prove which funds the Treasurer is assigned to, nor distinguish central funds in the payment update predicate.
3. **The core profile model does not establish per-user fund assignments.** Fund-level proof isolation therefore needs an explicit authoritative assignment model or a carefully defined mapping from tambon-owned funds, with separate treatment for central funds. Do not claim stronger isolation than the source enforces.
4. **Member-own-payment row access does not authorize proof self-service.** A separate explicit decision and proof-specific endpoint policy are required.
5. **Storage authorization must be tied to the canonical payment UUID and a server-resolved proof association.** Never authorize from receipt number, legacy ID, filename, client-supplied Storage path, or a frontend capability flag.

## Proposed proof-specific policy baseline

- Admin: cross-tambon and cross-fund proof administration, with mandatory reason and audit record for exceptional cross-scope actions.
- Executive and Auditor: do not grant global proof read merely because current payment-row SELECT is broad. Keep denied by default until the business owner explicitly approves a proof-read scope.
- Treasurer: proof read/upload/replace only after a verified fund-scope rule and a proof-specific capability are established. Existing tambon scope is not evidence of individual fund assignment.
- Collector: scoped proof read only by default; upload/replace remains disabled until explicitly approved and separately granted.
- Registrar and Reviewer: denied by default. Reviewer is not a role in the current V67 enum; any future role must be explicitly added and tested.
- Member: own-payment proof access disabled until self-service is explicitly approved.
- Service role: trusted server only; never expose service credentials or direct client access.

## Required implementation gates

1. Resolve whether Executive and Auditor should have global, tambon-scoped, or no proof-read access.
2. Decide how Treasurer access maps to tambon-owned and central funds; identify/design the authoritative fund assignment model and its lifecycle.
3. Decide Collector upload/replace and member self-service access explicitly.
4. Keep one active proof per payment with immutable retained versions unless the business owner chooses otherwise.
5. Specify accepted formats, byte limits, retention after void/refund, replacement reason, quarantine, and restore rules.
6. Implement a trusted server endpoint that resolves payment and fund/member/tambon relationships from canonical database IDs, applies proof-specific authorization, validates file bytes, and writes an audit event.
7. Test RLS and Storage behavior with real JWT roles in an isolated Supabase-compatible environment. Disposable PostgreSQL policy prototypes alone cannot establish Storage object authorization or signed URL behavior.

## Verification boundary

The reviewed source establishes the behavior described above. It does not establish the current Production database catalog, deployed Edge Function version, current Storage policies/configuration, actual profile assignments, or the contents/existence of legacy proof objects. No Production data or object inventory was accessed.

## Decision

**Production rollout remains NO-GO.** The next safe step is to settle proof-specific role and fund-scope decisions, then implement and test the server boundary in an isolated environment. No Merge, Preview, or Deploy is requested by this document.
