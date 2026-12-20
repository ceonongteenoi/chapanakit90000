# V102.24 — Payment-proof visibility and financial-retention audit

## Status

Repository-only source audit and proposed decision gates. No runtime code, SQL, RLS, Storage, Edge Function, Auth, Production data, Preview, or deployment was changed.

## 1. Verified source facts

### Member visibility

- `v67_profiles.member_id` is a unique optional foreign key to `v67_members.id`.
- The current `v67_payments_read` policy permits a signed-in member to read payment rows where `payment.member_id = private.v67_profile_member()`.
- The current `v67_documents_read` policy permits a member to read document metadata when `member_id` equals their linked profile member.
- Neither policy creates a payment-proof relation. `v67_documents` has no `payment_id` parent, and the proposed normalized proof relation does not yet exist.
- Existing Storage object policies apply to the `docs` bucket and do not bind an object to a payment/member parent. They are not proof-specific authorization.

**Conclusion:** Member self-service payment-row visibility exists, but it does not prove that a member may read a payment-proof object. Do not expose a proof merely because the member can see the payment row or a document metadata row. Member proof access remains disabled until an exact payment-to-proof parent check and identity-linking policy are approved and tested.

### Executive and Auditor visibility

- The current payment SELECT policy has a broad role branch for `admin`, `executive`, and `auditor`.
- The current document SELECT policy also has a broad role branch for `admin`, `executive`, and `auditor`.
- The existing `docs` Storage read policy's legacy JWT-role predicate lists Auditor, Treasurer, Registrar, and Admin, but not Executive. Because it reads `app_metadata.app_role` rather than the active V67 profile, this is a separate legacy authorization source and must not be treated as the normalized proof role model.
- A PostgreSQL row-read permission does not grant Storage object access. The legacy Storage policy also trusts a different role source (JWT app metadata), and neither current policy is a payment-proof-specific rule.

**Conclusion:** Executive/Auditor payment-row oversight must not automatically grant proof-byte access. Keep normalized proof reads denied by default for both roles until a separate proof-read capability, purpose, scope, and audit policy is selected. Admin retains cross-scope authority under the existing reason-and-audit rule.

## 2. Void/refund and retention source facts

The current `v67_payments` row has:
- `payment_status`: `pending`, `paid`, `voided`, or `refunded`;
- `voided_at`, `voided_by`, and `void_reason`.

The reviewed table definition has no corresponding `refunded_at`, `refunded_by`, or `refund_reason` fields. It also has no proof lifecycle relation. The current schema therefore records some void context but does not define a complete refund event or a proof-retention schedule.

The normalized proof design already requires retained prior versions and prohibits destructive overwrite. A void/refund status change must not cascade-delete proof metadata, source objects, prior versions, or audit history.

## 3. Proposed safe lifecycle pending business approval

1. Keep every verified proof version and its audit history when a payment becomes `voided` or `refunded`.
2. Do not delete, overwrite, or automatically purge proof objects as a side effect of void/refund, member archival, or payment status changes.
3. Treat void/refund as a financial lifecycle transition, not a proof deletion command.
4. For voided/refunded payments, deny ordinary member/operational proof reads by default until a distinct post-void/refund access policy is approved. Preserve controlled Admin/Auditor investigation access only after explicit capability and audit rules are defined.
5. Reconcile any future retention expiry through a separately approved, report-first legal/records schedule. No automatic deletion in the initial rollout.
6. Record refund metadata in a future audited financial event/ledger design rather than inferring it from `payment_status='refunded'` alone.

These are safety recommendations, not an implementation authorization or a user-selected retention period.

## 4. Replacement reason decision gate

The current design requires prior proof versions to remain retained. The API contract lists replacement reason as unresolved. The source audit does not establish a current server-enforced replacement-reason rule.

Recommended minimum:
- Require a non-empty reason for every replacement and correction.
- Store the reason on the new version and include actor, timestamp, payment/proof IDs, prior version, and request ID in the immutable audit event.
- Reject whitespace-only or generic placeholder reasons.
- Never edit the previous proof's bytes or rewrite its original upload metadata.

This recommendation remains unapproved until the business owner confirms it.

## 5. Decisions still needed

1. **Member proof visibility:** keep disabled, or allow a linked member to view only verified proofs for their own payment rows?
2. **Executive/Auditor proof visibility:** keep denied by default, or grant a proof-specific read capability? If granted, define tambon/fund scope and audit purpose.
3. **Void/refund access:** should proof bytes remain available only to Admin/Auditor investigation, or also to finance roles after the payment is voided/refunded?
4. **Retention period:** retain indefinitely pending a formal records schedule, or define a specific period and approved disposition process?
5. **Replacement reason:** confirm mandatory reason for every replacement/correction.

## 6. Required tests after decisions

Use synthetic identities, payments, and files:
- A member can never read another member's proof, even with a forged payment/proof ID.
- A member with a valid own payment row still cannot read proof bytes unless member self-service is explicitly enabled.
- Executive/Auditor payment-row SELECT does not implicitly grant proof read URL issuance.
- A proof URL request rechecks current profile, capability, exact payment association, and payment status.
- Void/refund never deletes proof metadata, objects, superseded versions, or audit events.
- Post-void/refund reads follow the selected access policy.
- Replacement without the selected reason policy is rejected; successful replacement retains the prior version.
- No user-supplied storage path can widen access.

## Release gate

Production remains **NO-GO** for normalized payment-proof implementation. This audit records source facts and recommended safe defaults only. No Merge, Preview, or deployment is requested.
