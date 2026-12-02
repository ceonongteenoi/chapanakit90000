# v70 Document & Receipt Subsystem Specification

Status: **Planned / specification baseline**  
Target branch: `v70-neon-preview`  
Production impact: **None** — this document does not change production data, schema, or deployment.

## 1. Design constraints

- Preserve the receipt layout the project owner previously selected from their supplied reference image. Do not substitute a generic receipt template. Re-open the original reference asset before implementing the final print layout; if that asset is unavailable in the working context, request it rather than guessing.
- Use the group's approved emblem/logo and Thai typography. Keep the document legible on mobile preview and on printed paper.
- Receipts must be generated from persisted payment transactions. Never create an unrelated receipt record that can be mistaken for a payment.
- Use Thai Buddhist Era dates for display while storing timestamps and dates in canonical database formats.
- Build and test in Neon Development / Vercel Preview first. No production migration, deployment, or live-data transformation is authorized by this specification.

## 2. Document types in scope

1. **Official payment receipt** — member/payer, receipt number, issue date, payment purpose or period, itemized amounts, total numeric amount and Thai amount-in-words, receiving officer, and approval/signature areas.
2. **Payment voucher** — payee, reason, supporting reference, itemized disbursement, amount, preparer/checker/approver/payee sign-off.
3. **Membership application** — applicant identity and contact details, membership details, beneficiary details, supporting-document checklist, and signatures.
4. **Membership certificate / status letter** — member identity, status, effective date, authorized signatory, and verification reference.
5. **Arrears / payment notice** — member, relevant period(s), outstanding balance, payment instructions, and issue history.
6. **Financial and operational reports** — income, expenses, balances, member payment history, fund-level and subdistrict-level summaries, and period closing reports.

## 3. Receipt lifecycle and accounting integrity

Recommended lifecycle:

- A receipt is created only from a confirmed payment transaction.
- Receipt issuance and payment linkage are committed atomically in one database transaction.
- Every receipt has an immutable, unique receipt number within the defined numbering scope (recommended: organization + fiscal/calendar year + sequence).
- Reprinting does not issue a new receipt number. The print view must visibly mark subsequent copies as **สำเนา** while retaining the original issue date and receipt number.
- A correction after issuance must not silently overwrite the original. Use a controlled void/cancel workflow with reason, actor, timestamp, and audit event; issue a replacement only through an explicitly linked replacement flow.
- A voided receipt remains searchable and reportable as voided, but is excluded from valid-receipt totals.
- Payment reversal/refund and receipt voiding must be represented as explicit accounting events, not deletion of history.
- Prevent duplicate issuance with database uniqueness and idempotency controls, not only disabled buttons in the UI.

## 4. Suggested data model (to validate against existing schema before migration)

- `document_sequences`: document type, organization/fund scope, year, next number, and concurrency-safe sequence state.
- `documents`: document ID, type, human-readable number, status, issue date, linked business-record ID, template version, creator, and timestamps.
- `receipt_details`: receipt/document ID, payment transaction ID, payer/member reference, purpose/period snapshot, line items, subtotal, adjustments, and total.
- `document_events`: append-only issue, reprint, void, replacement, and status-change events with actor, timestamp, reason, and metadata.
- `document_files` (optional): generated PDF storage key, checksum, template version, and generation timestamp. Do not store public, guessable file URLs for documents containing personal data.

These are logical entities, not an instruction to create duplicate tables. Inspect the existing v67 payment, receipt, audit, member, and fund schema first; reuse compatible records and relationships where sound.

## 5. Permissions

Enforce authorization server-side and with database policies; hiding buttons is not security.

- Admin: configuration and full authorized document administration.
- Executive / authorized approver: approve or void within delegated authority.
- Treasurer: issue receipts from eligible payments, prepare payment vouchers, and view financial reports.
- Registrar: prepare and print membership applications/certificates and view permitted member records.
- Collector: record eligible collections and issue receipts only within assigned scope.
- Auditor: read-only access to documents, event history, and reports.
- Member: only their own permitted statements/status documents, subject to the separately approved member self-service design.

Apply tambon/fund scope checks where applicable. Sensitive member identifiers must be masked in lists and omitted from document URLs and logs.

## 6. Print and export requirements

- Preserve the selected reference receipt layout after the original sample is reviewed.
- Support A4 and a compact receipt-paper layout where operationally needed.
- Provide print preview, PDF export, and controlled reprint.
- Thai text, Buddhist Era display dates, amount-in-words, logo/emblem, page breaks, and signature areas must render correctly.
- Include a clear original/copy/void status. A copied print must never look like a newly issued receipt.
- Store or reproduce the exact template version used for historical documents so reprints remain consistent.

## 7. Reports and reconciliation

- Daily/monthly/yearly income and expense summaries.
- Payment totals by member, fund, and subdistrict.
- Issued, reprinted, voided, and replacement receipt registers.
- Reconciliation between payment transactions, receipts, journal entries, and period closing totals.
- Drill-through from report totals to authorized source transactions.
- Explicitly label draft/unposted items and exclude them from finalized totals.

## 8. Audit, security, and privacy

- Audit create, issue, print/reprint, download, approve, void, replace, and permission changes.
- Record actor, action, target, timestamp, reason, and correlation/idempotency key; do not log passwords, access tokens, full national ID numbers, or database credentials.
- Apply least privilege, RLS, server-side role checks, and organization/tambon scope checks.
- Keep generated PDFs private and authorize every download.
- Backups must include document metadata and relationships; restoration must preserve unique numbering and audit history.
- Do not copy production personal data into Neon Development. Use synthetic test records and dedicated test accounts.

## 9. Implementation sequence and acceptance criteria

### Phase A — schema and workflow discovery
- Inspect current payment, receipt, journal, audit, member, fund, role, and RLS structures.
- Identify existing receipt-related code and avoid duplicate sources of truth.
- Confirm the supplied receipt reference image is available and record its layout requirements.

### Phase B — development schema and service layer
- Draft reversible, development-only migrations.
- Add concurrency-safe numbering, payment linkage, idempotent issuance, void/replacement events, and audit records.
- Add server-side authorization and scope enforcement.

### Phase C — UI and document rendering
- Build receipt issue/preview/reprint screens based on the approved reference.
- Add vouchers, membership forms, letters/notices, and report layouts.
- Provide A4/receipt print styles and private PDF export.

### Phase D — verification
- Test duplicate clicks/retries, concurrent issuance, numbering rollover, void/replacement, reprint-as-copy, permissions, cross-tambon denial, Thai rendering, and report reconciliation.
- Run automated tests and manual Preview acceptance checks using synthetic data only.
- Confirm no production environment variable, database, or live data is touched.

### Release gate
Do not merge to `main`, run production migrations, or deploy this subsystem to Production until the owner reviews the receipt preview and explicitly approves the release.

## 10. Confirmed receipt visual reference

The approved reference asset is **`ใบเสร็จรวมยอดหลายกองทุน 4 ตำบล.png`** (portrait A4-style receipt). Preserve these visual characteristics:

- White/light-blue paper with a formal navy-blue and gold palette.
- Round gold group emblem at upper left; large navy title **ใบเสร็จรับเงิน** and the four-subdistrict organization heading.
- Gold divider with a small centered diamond motif.
- Receipt number, payment date, payer name, and member number on the left; pale-blue multi-fund information panel on the right.
- A full-width table with navy header and white labels: sequence, fund, quantity, unit rate, and amount.
- Pale-blue total band, dark-navy amount panel with gold-highlighted numerals, and Thai amount-in-words beneath.
- Pale-blue thank-you panel and motto, two signature areas, and the navy/gold footer band.
- The receipt must adapt the number of fund rows without breaking the A4 print layout. For one fund, show the single-fund variant rather than claiming it is a multi-fund receipt.

The current print renderer embeds a cropped copy of the gold group emblem from the approved receipt reference and provides an initial HTML/A4 implementation of this visual direction. Final print-scale calibration and owner review are still required.
