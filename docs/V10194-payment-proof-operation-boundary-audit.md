# V101.94 — Payment proof operation-boundary audit

Status: source-level audit and static regression tests only. Findings describe the reviewed `index.html` implementation, not proof of an exploit or a Production incident.

## Observed implementation after V102.08

The reviewed payment-proof extension in `index.html`:
- `proofRead(f)` accepts PDF up to 900 KB and image files that are resized; it returns a data URL payload.
- Initial payment creation reads `#pProof`, calls the existing payment creation function, then assigns the same proof object to newly created payment records as `p.proof`.
- Late attachment handler `A.proofSave` checks that the payment exists, has no proof, `need('fin.receive')` passes, and a file was selected. It then stores the proof in `p.proof`, writes an audit entry, saves, and rerenders.
- `A.proofView` now checks `can('payment_proof.read')` before resolving a payment from client-side `S.pays` and opening the proof. This is a frontend defense-in-depth control, not a server authorization boundary.
- The printed-receipt path includes image proof only when `can('payment_proof.read')` is granted.
- The permission catalog grants `payment_proof.read` through Admin's wildcard. No non-Admin built-in role receives this capability by default.
- The proof data remains attached to the legacy payment object; this change does not create normalized `v67_documents` metadata or a payment-proof relation.

## Findings and risk classification

### F1 — Frontend proof-read guard added; server-side authorization remains incomplete
V102.08 adds a dedicated local permission check before the proof-view handler resolves the payment, and gates image-proof inclusion in printed receipts. This is frontend defense-in-depth only. It does not protect proof bytes already delivered to a browser, local backups, or backend endpoints. Server-side authorization must independently authenticate the caller, resolve the payment from trusted records, derive its member/fund/tambon scope, and authorize the exact payment before returning metadata or proof bytes. Do not describe the frontend guard as complete proof protection or as evidence that an unauthorized disclosure occurred.

### F2 — Initial and late proof writes use legacy client-side payment state
Proofs are assigned to `p.proof` on payment objects. This path is separate from normalized document metadata and the proposed explicit fund-assignment model. Do not assume the V67 document RLS or Storage policies protect this legacy path.

### F3 — Initial payment proof attaches to every payment created by the form call
The source uses the newly added payment slice and assigns the same selected proof object to each item in that slice. Before changing this behavior, verify whether a single payment form can create multiple payment rows and whether sharing one proof across those rows is intentional. This is a consistency question, not evidence of corruption.

## Required server-side operation contract

| Operation | Proposed authority | Required checks |
|---|---|---|
| Attach at payment creation | Admin; Treasurer/Collector only with applicable finance permission and exact fund assignment | Server-resolved payment/member/fund; active profile; fund active; atomic payment + evidence metadata + audit |
| Attach late | Admin; Treasurer/Collector only with applicable finance permission and exact fund assignment | Existing payment UUID; no active proof; exact fund/tambon; idempotency; audit |
| View/download | Admin; staff only under the separately granted proof-read capability and exact payment scope | Server-side explicit read permission; payment-derived fund; member/tambon; object/metadata parity |
| Replace/supersede | Admin only until a separate policy is approved | Preserve prior version; reason; audit; no silent overwrite |
| Delete/archive | No ordinary hard delete | Retention policy; reason; audit; durable object cleanup/reconciliation |
| Member self-service | Not approved by current source contract | Own payment only, if separately approved and implemented |

Do not infer proof-read access from `fin.view`, `documents.read`, or `fin.receive` alone. The frontend capability is `payment_proof.read`; it is not a substitute for server-side authorization. Admin-wide authority is preserved across all four tambons and central funds, with reason and audit for exceptional/corrective or destructive actions.

## Remediation sequence

1. Keep the dedicated frontend `payment_proof.read` guard as defense-in-depth; do not treat it as the security boundary.
2. Move authorization to a trusted server-side command that resolves payment identity and derives member/fund/tambon from stored records; never trust client-supplied scope.
3. Establish payment-proof metadata with a payment parent, version/lifecycle, uploader, content type/size, storage path, and audit linkage. Do not misclassify proof as a member/application/claim document.
4. Enforce identical authorization on metadata read, signed download, replacement, archive, and export.
5. Keep the legacy proof reader compatible during a controlled migration; do not change bucket restrictions or remove legacy objects until inventory and parity tests pass.
6. Test with synthetic users and payments through real JWT/PostgREST/Storage in an approved disposable environment before Production changes.

## Static regression coverage

Tests pin the observed role defaults, initial and late proof write paths, the explicit `fin.receive` check on late attachment, the frontend `payment_proof.read` guard before payment resolution, and the receipt proof gate. Tests are source contracts only; they do not simulate browser routing, backend authorization, or real Storage access.

## Safety boundary

No SQL migration, RLS or Storage policy, bucket setting, Edge Function, Auth setting, secret, application code, Storage object, Production data, Vercel Preview, or deployment is changed by this audit.
