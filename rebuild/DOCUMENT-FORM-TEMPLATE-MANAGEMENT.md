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


## 23. Document Version Control & Approval Workflow

The version workflow UI records synthetic browser-memory proposals only. It does not approve, publish, sign, store files, or change the active official template.

- Every proposal must identify template ID, proposed version, source reference/checksum, actor, action, and reason/change description.
- The lifecycle is proposal → source verification → reviewer assessment → owner sign-off → authorized approval → release gate. The exact authority matrix must be configured and enforced by the backend, not inferred from client controls.
- The proposer must not approve their own high-impact change. Review and approval require independent identities and validated fund/tambon scope. Admin capability does not bypass reason, evidence, audit, or separation-of-duties controls.
- Approved versions are immutable. A change creates a new version linked to the prior version with source checksum, diff/evidence references, actor, approver, timestamp, and reason. Concurrent edits require optimistic version checks.
- Supersede and rollback are new audited release events. Never rewrite or delete prior approval history. Rollback must reference a previously approved version and pass current authorization and compatibility checks.
- Receipt template/versioning remains paused; no receipt sequence, issue, or numbering configuration is included.
- Production implementation requires private document storage, malware/content validation, short-lived authorized access, audit integrity, backup/restore coverage, and business-owner approval.


## 24. Document Release & Distribution

The release center records synthetic requests in browser memory only. It does not create, print, download, publish, or share a document.

- Release requires an immutable approved version, current source verification, owner sign-off, and a release gate.
- Authorization must be recalculated server-side for every view, print, download, and export. Never trust client-supplied fund, tambon, role, or member identifiers.
- Member-specific records are self-only for members; staff access requires explicit fund/tambon scope and a documented operational purpose.
- Private files must remain in private storage. Use short-lived, single-purpose signed URLs after authorization; avoid permanent public URLs and prevent leakage through logs, analytics, referrers, or cache.
- Print, download, view, and bulk export are distinct capabilities. Log actor, recipient/subject scope, document/version, purpose, timestamp, outcome, and correlation ID without logging sensitive document contents.
- Fail closed for sensitive delivery if authorization, approval state, or audit recording cannot be confirmed. Define revocation and superseded-version behavior before production.
- Bulk export requires separate elevated permission, explicit reason, scope checks, rate/volume controls, and auditable approval where appropriate.
- Receipt release remains paused. No receipt numbering, issuance, or real document delivery is implemented.
- Production rollout requires private-storage policy, retention, backup/restore, security review, and business-owner approval.

 
## 25. Document Access Audit & Retention

The center is a synthetic, browser-memory-only review surface. It does not connect to private storage, record real access events, set retention periods, archive files, or delete records.

- Treat view, print, download, export, denied access, and administrative access as distinct auditable events.
- Record actor, subject/recipient scope, document ID and immutable version, fund/tambon scope, purpose, timestamp, outcome, and correlation ID. Do not log document contents, national identifiers, passwords, tokens, or signed URL secrets.
- Recalculate authorization server-side for each operation. Client filters, role labels, and user-supplied scope are never authoritative.
- Keep audit events append-only with integrity protection, restricted access, monitoring, and backup/restore coverage. Retention of audit evidence must not silently erase the history required to explain prior access.
- Retention schedules must be approved against applicable law, official rules, contractual duties, operational needs, and the responsible record owner. Do not invent a retention duration in the Sandbox.
- Apply legal hold and investigation hold before any disposal review. Finance evidence, receipts, approvals, and audit records must not be deleted merely because a generic schedule elapsed.
- Disposal is a separate controlled workflow: inventory exact records, confirm no hold, verify authority and scope, require independent approval where appropriate, record reason/evidence, execute through a controlled backend job, and retain a tamper-evident disposal certificate/event.
- Archive, hold, review, and disposal proposal are not equivalent to execution. Fail closed if authorization, hold status, approval, or audit integrity cannot be verified.
- Production rollout requires a record-class inventory, approved schedule, owner sign-off, legal/compliance review, server-side policy enforcement, private storage integration, and tested recovery.


 
## 26. Document Lifecycle & Legal Hold Workflow

This workflow is a proposed control model. The current UI is synthetic and browser-memory-only; it does not create, enforce, release, or record a real legal/investigation hold.

### Case and state model
- Each case identifies exact document IDs and immutable versions, record class, fund/tambon scope, requester, reason, authority/reference, timestamps, and append-only transition history.
- Proposed lifecycle: Draft → Submitted → Under review → Hold active → Release requested → Hold released → Closed. Rejected cases retain their decision and reason.
- Review-only cases may close after documented review. A hold request cannot become active without authority/reference, independent approval, scope verification, and an audit event.
- The requester must not approve their own case. Production authorization must use server-derived identity and capabilities, not client-supplied actor or role fields.
- A release request requires confirmation that the underlying matter has ended and that no other active hold applies. Release approval must be independent and audited.
- Releasing a hold does not authorize disposal. Disposal remains a separate workflow governed by the approved retention schedule and independent authorization.

### Required safeguards
- Enforce holds at the storage and document-service layer so deletion, overwrite, lifecycle expiration, and bulk export cannot bypass them.
- Resolve all active holds for a document across all matters and scopes; one released case must not cancel another active hold.
- Preserve original evidence and versions. Corrections are additive; never rewrite prior decisions or event history.
- Fail closed when authorization, hold status, document identity, or audit integrity cannot be verified.
- Require reason, authority/reference, reviewer identity, decision, timestamp, affected scope, and evidence reference for every approval or rejection.
- A production implementation must support conflict checks, concurrent updates/version checks, notifications to record owners, periodic hold review, expiry reminders, and a documented release checklist.
- Test that backup restore, archive jobs, retention jobs, and exports all respect active holds.

### Acceptance gate
No production enablement until legal/records owners approve the authority matrix and lifecycle policy; backend enforcement and immutable audit are implemented; cross-fund/tambon scope and concurrent hold cases are tested; storage/backup/retention jobs cannot bypass holds; and an isolated end-to-end test is passed. This contract does not authorize Production changes, file deletion, retention jobs, deployment, or credential changes.

