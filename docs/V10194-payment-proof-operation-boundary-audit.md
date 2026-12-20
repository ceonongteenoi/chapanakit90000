# V101.94 — Payment proof operation-boundary audit

Status: source-level audit and static regression tests only. Findings describe the reviewed `index.html` implementation, not proof of an exploit or a Production incident.

## Observed legacy implementation

The reviewed payment-proof extension in `index.html`:
- `proofRead(f)` accepts PDF up to 900 KB and image files that are resized; it returns a data URL payload.
- Initial payment creation reads `#pProof`, calls the existing payment creation function, then assigns the same proof object to newly created payment records as `p.proof`.
- Late attachment handler `A.proofSave` checks that the payment exists, has no proof, `need('fin.receive')` passes, and a file was selected. It then stores the proof in `p.proof`, writes an audit entry, saves, and rerenders.
- `A.proofView` resolves a payment from client-side `S.pays` and opens the proof or empty state. The handler itself contains no explicit `can('fin.view')`, `can('documents.read')`, `need(...)`, or equivalent proof-read authorization check before rendering the proof.
- V102.08 adds a dedicated frontend `payment_proof.read` capability check before the viewer resolves the payment, and suppresses image-proof inclusion in printed receipts without that capability. This is defense-in-depth only; it does not provide server-side authorization for proof bytes.
- Default roles include `fin.view` for Executive, Treasurer, Collector, and Auditor; `documents.read` for Treasurer, Registrar, and Auditor; Collector does not have `documents.read` by default. These are UI permission defaults, not server-side authorization guarantees.
- The proof data is attached to the legacy payment object; the reviewed handler does not write normalized `v67_documents` metadata or a payment-proof relation.

## Findings and risk classification

### F1 — Proof-read handler has no explicit permission guard
The proof-view handler has no local permission check, unlike the late-attachment handler which checks `fin.receive`. This is a source-level authorization-boundary gap. Whether a user can reach the handler or obtain data depends on broader application state, routing, data synchronization, and backend enforcement not established by this static review. Do not describe this finding as a confirmed unauthorized disclosure.

### F2 — Initial and late proof writes use legacy client-side payment state
Proofs are assigned to `p.proof` on payment objects. This path is separate from normalized document metadata and the proposed explicit fund-assignment model. Do not assume the V67 document RLS or Storage policies protect this legacy path.

### F3 — Initial payment proof attaches to every payment created by the form call
The source uses the newly added payment slice and assigns the same selected proof object to each item in that slice. Before changing this behavior, verify whether a single payment form can create multiple payment rows and whether sharing one proof across those rows is intentional. This is a consistency question, not evidence of corruption.

## Required operation contract before implementation

| Operation | Proposed authority | Required checks |
|---|---|---|
| Attach at payment creation | Admin; Treasurer/Collector only with applicable finance permission and exact fund assignment | Server-resolved payment/member/fund; active profile; fund active; atomic payment + evidence metadata + audit |
| Attach late | Admin; Treasurer/Collector only with applicable finance permission and exact fund assignment | Existing payment UUID; no active proof; exact fund/tambon; idempotency; audit |
| View/download | Admin; staff only under a separately approved proof-read capability and exact payment scope | Explicit read permission; payment-derived fund; member/tambon; object/metadata parity |
| Replace/supersede | Admin only until a separate policy is approved | Preserve prior version; reason; audit; no silent overwrite |
| Delete/archive | No ordinary hard delete | Retention policy; reason; audit; durable object cleanup/reconciliation |
| Member self-service | Not approved by current source contract | Own payment only, if separately approved and implemented |

Do not infer proof-read access from `fin.view`, `documents.read`, or `fin.receive` alone. The exact roles allowed to view proofs remain a business decision. Admin-wide authority is preserved across all four tambons and central funds, with reason and audit for exceptional/corrective or destructive actions.

## Remediation sequence

1. Confirm the intended proof-read roles, especially Collector, Executive, Auditor, and Member. Until decided, the secure implementation default is deny for non-Admin proof reads.
2. Move authorization to a trusted server-side command that resolves payment identity and derives member/fund/tambon from stored records; never trust client-supplied scope.
3. Establish payment-proof metadata with a payment parent, version/lifecycle, uploader, content type/size, storage path, and audit linkage. Do not misclassify proof as a member/application/claim document.
4. Enforce identical authorization on metadata read, signed download, replacement, archive, and export.
5. Keep the legacy proof reader compatible during a controlled migration; do not change bucket restrictions or remove legacy objects until inventory and parity tests pass.
6. Test with synthetic users and payments through real JWT/PostgREST/Storage in an approved disposable environment before Production changes.

## Static regression coverage

Tests pin the observed role defaults, initial and late proof write paths, the explicit `fin.receive` check on late attachment, and the lack of a local proof-read permission check. Tests are source contracts only; they do not simulate browser routing, backend authorization, or real Storage access.

## Safety boundary

No SQL migration, RLS or Storage policy, bucket setting, Edge Function, Auth setting, secret, application code, Storage object, Production data, Vercel Preview, or deployment is changed by this audit.