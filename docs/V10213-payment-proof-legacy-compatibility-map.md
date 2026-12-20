# V102.13 — Legacy payment-proof compatibility map

Status: source-level compatibility map and regression contract only. No runtime code, schema, Storage configuration, migration, legacy data, Production resource, Preview, or deployment is changed.

## 1. Source locations verified on main

The current legacy payment-proof path is implemented in `index.html` (reviewed source lines 4366–4377):

| Source location | Observed behavior | Compatibility implication |
|---|---|---|
| `proofRead(f)` | Accepts PDF up to 900 KB; image files are resized; returns `{name,type,data}` with a data URL. | Legacy evidence is embedded in browser-side state, not represented as a normalized Storage object reference. |
| `payForm` wrapper | Adds the `#pProof` file input to the payment form. | The UI selection is attached to the existing legacy payment flow. |
| `F.pay` wrapper | Reads `#pProof`, calls the original payment writer, then assigns the same `pr` object to every newly appended payment in `S.pays.slice(n)`. | A single form submission may create multiple payment rows that share one proof payload. Do not assume one selected file means one payment. |
| `receipt` wrapper | Appends proof to printed receipt only when `payment_proof.read` is present and proof type is image. | PDF proof is not appended by this image-only print extension; preserve existing receipt behavior until a deliberate replacement is tested. |
| `A.proofView` | Checks frontend `payment_proof.read`, resolves payment from `S.pays`, then renders the data URL. | This is a client-side UX gate, not a trusted authorization boundary. |
| `A.proofSave` | Late attachment requires an existing payment, no current proof, `fin.receive`, and a selected file; writes `p.proof` and an audit event. | Current late-attach behavior is single-attach/no-replace. A normalized replace workflow must not silently change it. |
| receipt observer | Finds legacy receipt numbers in rendered DOM and resolves the matching `S.pays` row by `p.no`; shows view/attach control based on frontend capabilities. | Receipt number is a UI lookup key in this path, not by itself proof of a safe normalized payment mapping. |

The monthly-payment wrapper later in `index.html` (around lines 4477–4480) also reads `#pProof` and creates one payment row per eligible fund. Its current code path must be reviewed independently before any upload migration: do not assume the earlier `F.pay` wrapper covers every payment creation route.

## 2. Normalized schema boundary

The V67 core migration defines `public.v67_payments` with:
- UUID primary key `id`;
- optional `legacy_id` and `receipt_no`;
- required `member_id`, nullable `fund_id`;
- payment type, amount, method, status, paid timestamp, collector, void metadata, and timestamps.

It defines `public.v67_documents` with exactly one of `member_id`, `application_id`, or `claim_id`; it has no `payment_id` parent. Therefore, a payment proof must not be represented as an ordinary member/application/claim document.

The existence of `legacy_id` and `receipt_no` columns does not prove that every legacy `S.pays` record has a verified normalized counterpart. No record-level mapping was established in this source review.

## 3. Safe mapping requirements

Before a legacy proof can be migrated, a separate reconciliation process must establish all of the following for each payment:
1. A stable legacy payment identifier and exactly one normalized `v67_payments.id`.
2. Matching member identity and fund identity from trusted records, including the central-fund case.
3. Matching receipt number, amount, payment type/period, date, and status where those fields exist; conflicts must be quarantined for review, not guessed.
4. Whether one legacy proof was intentionally shared by multiple payment rows in a single form submission. If so, the mapping must explicitly represent that relationship without silently duplicating or misattributing evidence.
5. A verified proof inventory (presence, file type, byte size, and cryptographic hash) without placing proof contents or personal data in logs or reports.
6. A rollback/reconciliation path that preserves the original legacy record and object until normalized read access is verified under the intended roles.

A receipt number alone, a member ID alone, or approximate amount/date matching is insufficient to authorize an automatic migration.

## 4. Compatibility invariants

- Keep legacy reads available until normalized proof reads are proven for the exact payment and intended roles.
- Do not change the existing `docs` bucket or its policies as a side effect of payment-proof work.
- Do not trust browser-provided member, fund, tambon, role, object path, MIME, or file extension.
- Resolve the payment server-side and derive member/fund/tambon from trusted database relationships.
- Preserve old proof versions; do not overwrite, delete, or mark migrated solely because metadata was inserted.
- Keep payment proof access distinct from `fin.view`, `fin.receive`, and `documents.read`; frontend capability checks are not server authorization.
- Admin retains cross-tambon and central-fund authority, with reason and immutable audit for exceptional/corrective/destructive actions. Other roles remain scoped to explicit fund/tambon assignments and capabilities.

## 5. Blockers and next implementation gate

The five business decisions in V102.10 remain unresolved: simultaneous proofs versus retained versions, accepted formats/size caps, Collector upload/replace authority, member self-service visibility, and void/refund retention/replacement reasons.

The next safe engineering step is a disposable-fixture mapping prototype and tests for ambiguous/multiple-payment legacy cases. Do not write a production migration, read/export legacy proof contents, alter Storage, or deploy an Edge Function until the business decisions and a disposable Supabase integration environment are approved.

## 6. Evidence and limits

This document records repository source structure only. It does not establish the contents, count, accessibility, or mapping of any Production legacy KV records or Storage objects. No Production data or proof contents were read.
