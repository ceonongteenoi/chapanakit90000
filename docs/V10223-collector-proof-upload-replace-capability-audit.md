# V102.23 — Collector Proof Upload/Replace Capability Audit

## Status

Repository-only source audit. No Collector permission, client code, RLS, Storage, Edge Function, Production data, Preview, or deployment was changed.

## Verified current application behavior

### Legacy UI role defaults

The `index.html` role matrix defines Collector with:
- `fin.view`
- `fin.receive`
- `report.export`
- `member.view`

The late-attachment UI and action `A.proofSave` both gate proof attachment on `can('fin.receive')`. The action rejects when a proof is already present, writes the proof into browser-side payment state, appends a frontend audit event, and saves the local application state. The current UI therefore models one-time attachment, not replacement.

The proof viewer is separately gated by `payment_proof.read`. The file picker advertises `image/*,application/pdf`, which is legacy behavior and is not the approved allowlist for the future normalized proof flow.

### V67 database permissions

The reviewed V67 default permission function gives Collector `payments.read` and `payments.create`, but not `payments.update`. The payment INSERT policy checks `payments.create` and constrains the member to the actor's tambon (Admin exempt). The reviewed payment UPDATE policy does not grant Collector by default.

The V67 profile permission keys are not identical to the legacy UI keys. The UI's `fin.receive` is not itself a V67 database capability. A client-side `can('fin.receive')` check cannot authorize a normalized server-side proof upload.

### Payment record fields

V67 payment rows include `collector_id`, but that field alone does not establish a proof-upload grant, and the reviewed RLS policy does not use it as a proof-specific authorization predicate.

## Security and product implications

1. Do not translate legacy `fin.receive` directly into normalized proof upload/replace permission.
2. Do not let Collector replace a proof merely because the Collector can create payment records or attach a proof in the legacy UI.
3. A normalized endpoint must authenticate the actor, load the active database profile, resolve the canonical payment, and apply a separate proof-specific capability and selected tambon/fund scope.
4. The endpoint must reject replacement by default until the business owner explicitly approves who may replace and what reason is required.
5. The one-active-proof/version-history rule remains in force. A replacement creates a new version and retains the prior version; it never overwrites the prior object.
6. Keep legacy UI behavior unchanged in this documentation-only phase. Do not narrow the legacy `image/*` picker as an accidental side effect of the new normalized-flow allowlist.

## Decision required before implementation

The Collector upload/replace business rule remains open. The following are possible policies, not selected:

- **No Collector upload:** Collector can create payment records but proof attachment is restricted to an explicitly approved finance role.
- **Upload only:** Collector may attach the first proof to a payment in the Collector's verified scope; replacement is denied.
- **Upload and replace:** Collector may attach and replace proofs in the verified scope, with mandatory reason, retained prior versions, and audit.

The exact fund/tambon scope must also follow the separately unresolved V102.22 decision gate.

## Safe default

Until explicitly decided, normalized payment-proof upload and replacement by Collector remain denied. Do not alter the legacy UI or existing records as part of this decision.

## Release gate

No implementation or Production change is authorized by this audit. Production remains NO-GO until the business decisions are confirmed and disposable Supabase integration tests pass.
