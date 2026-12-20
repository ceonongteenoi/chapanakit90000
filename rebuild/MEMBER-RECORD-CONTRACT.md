# Member Record & Document Handling Contract — Rebuild V1

**Status:** proposed design contract; not a production schema or authorization policy.  
**Environment:** parallel rebuild / synthetic data only.

## Purpose

Define the sections of a member file without inventing original application or register fields. The member file is a navigation and review surface; the authoritative field inventory must come from approved source documents.

## Member file sections

1. **Identity and registry summary** — display only the minimum identifiers needed for the current task. Exact personal fields remain pending source verification.
2. **Fund membership** — fund, membership category, registration reference, effective date, status, and relevant history once verified against source records.
3. **Beneficiaries** — preserve the original form's exact labels, prefixes, relationships, and ordering. Do not infer or add beneficiary fields.
4. **Supporting documents** — document type, required/optional rule, received status, verification status, uploader, timestamp, and restricted file reference. Exact document checklist is pending owner confirmation.
5. **Activity history** — append-only audit events for authorized changes and reviews.
6. **Finance summary** — show only reconciled transactions from the correct fund ledger. Do not derive balances from application status or unverified totals.
7. **Corrections and amendments** — preserve prior values and record who changed what, when, and why. Sensitive before/after values should not be copied into general audit text.

## Data separation

- Keep each fund's membership and finance records logically separated by fund ID and enforce the boundary server-side.
- A user may see only records within assigned fund and tambon scope unless an explicit capability grants broader access.
- Admin capabilities must be explicit and auditable; the UI alone never grants access.
- Welfare fund remains collection-only. Do not create application or beneficiary workflows for it unless the owner separately approves that policy.

## Privacy and document security

- Store documents in private storage; never expose public object URLs for identity documents or signatures.
- Use short-lived authorized access and verify access on the server for every read/download.
- Do not put national ID numbers, full addresses, birth dates, signatures, or document contents in logs, analytics, URLs, or demo fixtures.
- Record document metadata separately from the file bytes. Apply file type/size validation and malware scanning before production enablement.
- Define retention, correction, and deletion rules with the data owner before importing real data.

## Audit event minimum

Each sensitive action should record actor, capability, fund/tambon scope, target record, action, server timestamp, reason, outcome, and correlation/version identifier. Audit records are append-only and access-controlled.

## UI acceptance checks

- Every section clearly distinguishes verified data, missing data, and pending source confirmation.
- Empty sections never imply that a member has no beneficiary or no documents; use "ยังไม่ตรวจสอบ/ไม่มีข้อมูลต้นทาง" rather than a false negative.
- No fabricated member values, balances, documents, or event history appear as real.
- Member details do not silently change the original application form.
- Mobile layout remains readable without horizontal overflow in the profile view.

## Production gate

Do not connect the member file to the existing Production Supabase project. Backend implementation requires a separate non-production environment, approved schema, row-level access policy, private storage policy, migration/recovery plan, and owner sign-off.
