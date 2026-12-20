# Document & Form Template Management Contract

## Current boundary
This center is a read-only synthetic template inventory. It does not generate, publish, issue, or persist official documents. The original source forms have not yet been verified page by page in this rebuild branch. Do not infer or invent field names, headings, legal declarations, signatures, beneficiary details, receipt formats, or document numbering.

## Template registry
Each template should have: stable template ID, document type, owning fund/group, source-file reference and checksum, source authority/owner, source effective date, version, lifecycle status, page count, review checklist, approver, effective-from date, superseded-by reference, and audit history. Store file content in private storage with server-side access controls; do not expose private document URLs publicly.

## Lifecycle
Use intake → source verification → field-by-field inventory → layout mapping → synthetic test → owner review → approval → publish → supersede/archive. A published version is immutable. Changes create a new version with reason, actor, approver, timestamp, and source diff. Rollback means selecting a previously approved version through a new audited release event, not editing history.

## Form fidelity
Transcribe original headings and fields verbatim. Preserve meaning, order, required/optional behavior, conditional sections, signature areas, beneficiary sections and print layout. Keep V98 as a visual/layout reference only; it is not authority for field content. Compare every page against the verified source and obtain business-owner sign-off before release.

## Fund separation and receipt boundary
Funeral assistance and welfare fund templates must have explicit fund scope and separate access rules. Welfare remains collection-only; do not create application templates for it without separately approved requirements. Receipt design/numbering remains paused until the user resumes it and confirms the real source formats and numbering scope.

## Acceptance gate
No template may be marked approved or published without an accessible source, page-by-page inventory, owner review, synthetic test data, print/mobile comparison, authorization checks, and audit trail. No Production storage, template publication, receipt issuance or numbering changes are authorized by this contract.


## 22. Document Verification Workflow

The verification workflow is a browser-only checklist for recording a synthetic review draft. It is not a document upload, OCR, source validation, legal review, approval, or publication service.

- Capture a non-sensitive source reference, page count, reviewer role/identifier, findings, and reason.
- Require source-origin confirmation, all-page review, wording/heading review, field/conditional review, signature/beneficiary review where applicable, fund-scope confirmation, and privacy-safe test notes.
- A completed checklist only means ready for owner review. It never marks a template approved or published.
- Do not enter national ID numbers, names, addresses, phone numbers, signatures, beneficiary details, or other member data in the Sandbox.
- Backend implementation must verify reviewer capability and fund/tambon scope, keep source files private, preserve immutable review events, and separate reviewer from approver for high-impact templates.
- Source file checksum, actual page-image evidence, version comparison, owner approval, and publication remain future backend requirements.
