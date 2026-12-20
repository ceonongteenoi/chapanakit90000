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



## 27. Document Evidence & Chain of Custody

The Evidence & Chain of Custody center is a proposed evidence-register and custody-event model. Its current interface uses synthetic examples and browser memory only; it does not receive or store real evidence, calculate checksums, prove integrity, or provide tamper-proof custody records.

### Evidence identity and provenance
- Assign each evidence item a stable, unique evidence ID. Preserve that identity across transfers, reviews, archival versions, and related cases.
- Record document/evidence class, originating source, source authority or custodian, received-from and received-by identities, received timestamp, version/reference, fund and tambon scope, linked case/application where applicable, and the operational purpose.
- Record provenance references without copying sensitive document contents into logs. Do not place national identifiers, member names, addresses, signatures, passwords, tokens, or private file URLs in the Sandbox.
- A corrected or replaced source is a new immutable version linked to its predecessor; never overwrite the original evidence record or silently change its provenance.

### Chain-of-custody events
- Treat creation, receipt, transfer, review, sealing/restriction, access, return, archive, and authorized disposition as distinct events.
- Each event records evidence ID and version, event type, actor identity derived by the server, from/to custodian where applicable, timestamp, purpose/reason, fund/tambon scope, outcome, and correlation/reference ID.
- Transfers require both source and destination custodians and acknowledgement. A missing acknowledgement or disputed handoff creates an exception requiring independent review.
- Keep events append-only. Corrections are new linked events that explain the correction; prior events must not be edited or deleted.
- Maintain a current-custodian projection only as a derived view of the event history, not as a replacement for the history itself.

### Integrity, access, and controls
- Compute cryptographic checksums from the actual received file bytes in a trusted server-side service. Record algorithm, digest, file size, timestamp, service identity, and verification result. Never fabricate a digest or treat a client-provided hash as proof.
- Re-verify checksums after transfer, storage migration, backup restore, and before evidentiary release where required. A mismatch creates a security/integrity incident; preserve the source and quarantine further processing pending review.
- Store evidence in private storage with encryption, least-privilege access, fund/tambon authorization, member self-only rules where applicable, and short-lived access grants. Recalculate permissions server-side for every view, print, download, or export.
- Record each access attempt, including denied access, with actor, evidence/version, purpose, scope, timestamp, outcome, and correlation ID. Do not log document contents or secret URLs.
- Integrate retention and legal-hold checks before archive, return, export, or disposition. Active holds block deletion, overwrite, expiry jobs, and bulk operations.
- Preserve financial evidence, receipt evidence, approvals, and audit history according to an approved records schedule. Do not invent retention periods or alter receipt numbering; receipt work remains paused.
- Apply separation of duties for high-impact evidence release, integrity exception resolution, and disposition. The requester must not approve their own request. Admin privileges do not bypass evidence, reason, scope, or audit controls.

### Incident and exception workflow
- Route missing evidence, broken custody links, disputed transfers, checksum mismatch, unexpected access, duplicate IDs, and scope mismatch to a documented exception queue.
- Preserve original bytes and event history, restrict further access where appropriate, notify the responsible record owner, capture investigation references, and require independent resolution.
- Fail closed if identity, authorization, evidence version, hold state, integrity verification, or audit recording cannot be confirmed.

### Acceptance gate
Production enablement requires approved evidence classes and owners, verified source intake, server-derived identity and scope, private storage, server-side checksum calculation and re-verification, append-only audit, transfer acknowledgement, exception handling, retention/legal-hold integration, backup/restore tests, and owner/security approval. This contract does not authorize Production writes, real document uploads, deletion, release, deployment, or receipt issuance.


## 28. Evidence Exception & Incident Review

The exception center is a proposed incident-intake and review workflow. The current interface contains synthetic examples only and stores changes in browser memory. It does not quarantine files, revoke access, notify owners, create real security incidents, or change evidence records.

### Event classification and intake
- Classify exceptions such as missing evidence, incomplete or disputed handoff, checksum/integrity mismatch, unexpected access, duplicate evidence identity, scope mismatch, and other provenance gaps.
- Capture incident ID, linked evidence ID and immutable version where known, source/reference, reporter, timestamp, fund/tambon scope, severity, description, operational impact, and initial action.
- Do not copy private document contents, national identifiers, member details, passwords, tokens, or signed URLs into incident descriptions or audit logs.
- Preserve uncertainty explicitly. An unverified report is not proof of misconduct, tampering, or loss; use neutral status and record the evidence needed to assess it.

### Triage, containment, and resolution
- Proposed lifecycle: Reported → Triage → Contained (when needed) → Resolved → Closed. Invalid transitions require an authorized exception/reopen process rather than silently changing history.
- Severity is a prioritization signal, not a substitute for impact assessment or authority. Critical/high integrity or unauthorized-access reports require prompt routing to the designated records/security owner.
- Preserve original evidence bytes, immutable versions, custody events, access logs, and relevant system metadata. Do not overwrite, delete, or recreate the original to hide a discrepancy.
- Containment is executed only by an authorized server-side service: for example, temporarily withholding release or restricting access to an affected evidence object. The Sandbox's status label does not perform containment.
- Resolution records root-cause assessment, evidence reviewed, affected scope, corrective action reference, residual risk, reviewer identity, and reason. Closure requires independent review for high-impact incidents.
- The reporter must not approve their own high-impact resolution. Admin privileges do not bypass scope, evidence, reason, separation-of-duties, or audit requirements.
- Reopening creates a new linked event or incident version; prior resolution and closure history remains immutable.

### Security, audit, and integration
- Recalculate actor identity, fund/tambon scope, and capabilities server-side. Never trust client-supplied role, reporter, severity, or scope as authorization.
- Append immutable events for report, triage, evidence preservation, containment, owner notification, investigation, resolution, closure, and reopening. Include actor, timestamp, reason, evidence references, outcome, and correlation ID.
- Fail closed if identity, audit integrity, evidence version, legal-hold state, or containment status cannot be verified.
- Integrate with Chain of Custody, Evidence Registry, Security & Access Monitoring, Document Access Audit, Legal Hold, Notification & Task Center, and Backup/Disaster Recovery.
- An integrity mismatch or disputed handoff must not be automatically resolved by recomputing a hash or changing the custodian field. Preserve the original finding and require independent investigation.
- Record owner notifications and acknowledgement as auditable events. Do not expose incident details to users outside the affected scope.

### Acceptance gate
Production enablement requires an approved incident classification/severity policy, designated incident and records owners, server-derived identity and scope, immutable event history, private evidence preservation, tested containment/release controls, legal-hold integration, independent resolution for high-impact cases, owner notification, backup/restore coverage, and an end-to-end incident drill. This contract does not authorize Production changes, actual quarantine, access revocation, file deletion, deployment, or receipt issuance.

## 29. Evidence Investigation & Root Cause Analysis

The RCA center is a proposed investigation workspace linked to an exception/incident and its immutable evidence references. The current UI uses synthetic records and browser memory only. It does not investigate real incidents, modify evidence, determine fault, or close a real incident.

### Investigation record and evidence discipline
- Every investigation links to an incident ID, affected evidence IDs and immutable versions where available, fund/tambon scope, investigator, record owner, opened timestamp, status, and a reason/reference.
- Separate confirmed facts, working hypotheses, and unknowns/evidence gaps in distinct fields. A statement is not a fact merely because it appears in an investigation note; production records must link each material fact to a source evidence reference and reviewer assessment.
- Record the evidence reviewed, evidence not available, collection limitations, relevant custody/access events, affected scope, impact, contributing factors, and residual uncertainty.
- Use neutral, non-accusatory language. An exception or anomaly is not proof of negligence, misconduct, tampering, or intent. Do not infer motive or assign blame from incomplete records.
- Optional methods such as 5 Whys and Fishbone may help structure analysis, but they are not substitutes for source evidence, independent review, or a documented alternative-hypothesis assessment.
- Preserve source records and prior investigation versions. Corrections and new findings are additive, linked revisions; never rewrite incident, evidence, custody, or audit history.

### Root-cause and CAPA workflow
- Consider cause domains independently: process gap, technical/storage issue, handoff/custody, permission/access, data-entry/identity, and external/unknown cause. Multiple contributing factors may coexist; do not force a single cause when evidence is insufficient.
- For each corrective and preventive action (CAPA), record the action, rationale, responsible owner, due date, affected scope, approval where required, completion evidence, residual risk, and a later effectiveness-review date and outcome.
- Distinguish immediate containment/correction from long-term prevention. A proposed action in the RCA workspace does not execute containment, change permissions, alter storage, or update the source system.
- Investigation lifecycle is proposed as Draft → Investigating → Independent review → Closed. Closure requires a supported conclusion or explicit unresolved status, documented CAPA/accepted residual risk, and reviewer sign-off. High/critical incidents require a reviewer independent from the investigator; the requester/investigator must not approve their own high-impact closure.
- A closed investigation can be reopened only through a new linked, audited revision/case event. Prior conclusions and review history remain visible and immutable.

### Human review, AI boundaries, and governance
- AI may assist with organizing evidence references, summarizing supplied facts, listing plausible hypotheses, identifying contradictions, and surfacing missing information. It must label generated content as suggestions and cite the underlying evidence references for human verification.
- AI must not determine guilt, misconduct, intent, disciplinary outcome, or legal responsibility; it must not invent facts, promote a hypothesis to a fact, approve CAPA, or close an incident.
- A qualified human investigator owns the assessment. An independent reviewer challenges evidence sufficiency, alternative explanations, scope, and CAPA. High/critical cases require records/security owner oversight under an approved authority matrix.
- Require server-derived actor identity, capability and fund/tambon scope for every read/write/review action. Never trust client-supplied actor, role, scope, incident severity, or reviewer identity.
- Append immutable events for investigation creation, evidence reviewed/added, hypothesis changes, findings, CAPA assignment/completion, independent review, closure, and reopening. Record actor, timestamp, reason, source references, outcome, and correlation ID without copying sensitive document contents or secrets into logs.
- Restrict access to the incident's authorized scope. Respect privacy, private storage, retention schedules, active legal/investigation holds, and chain-of-custody requirements. Fail closed if identity, scope, evidence version, hold state, reviewer independence, or audit integrity cannot be verified.

### Acceptance gate
Production enablement requires an approved investigation policy and authority matrix, incident/evidence linkage, source-referenced findings, immutable version history, server-side authorization, independent review for high/critical cases, CAPA ownership and effectiveness checks, legal-hold and retention integration, privacy/security review, and end-to-end tests with synthetic data. This contract does not authorize Production writes, real incident closure, evidence alteration, disciplinary decisions, deployment, or receipt issuance.

## 30. CAPA Effectiveness Review and Follow-up

The CAPA Effectiveness Review Center records whether an approved corrective/preventive action achieved its stated acceptance criteria. It is separate from incident closure and from authority to execute the corrective action. The current UI uses synthetic data and browser memory only.

### Required review record
- Link each review to the originating RCA, incident, CAPA action/version, fund/tambon scope, and relevant evidence references.
- Record the action as implemented, the review method, measurable acceptance criteria, evidence/reference IDs, reviewer findings, limitations, residual risk, review date, next review date where needed, action owner, independent reviewer, recording actor, and reason/approval reference.
- Keep outcomes distinct: Pending/insufficient evidence, Effective, Partially effective, and Ineffective/recurrence. Pending is never treated as passed.
- An Effective outcome requires verified evidence against the defined criteria. A reviewer must not mark an action effective based only on an assertion that the action was completed.
- Partially effective or ineffective outcomes require a documented follow-up action, accountable owner, due/next-review date, and reassessment of residual risk. Recurrence triggers a new or revised CAPA linked to the prior action; it must not overwrite the earlier result.
- Record the effectiveness window and sample/population examined where relevant. A one-time check may not establish sustained effectiveness; schedule a later review when the risk or control requires it.
- A new review is an append-only event. Corrections are new linked review entries; prior results, evidence references, and sign-offs remain immutable.

### Independence and separation of duties
- The reviewer must be independent from the CAPA owner and the person recording the result. High/critical incident reviews require an independent reviewer under the approved authority matrix and any additional security/records owner oversight.
- The CAPA center cannot execute permissions changes, delete or alter evidence, change finance records, approve a receipt, or close the originating incident. Those actions remain in their respective authorized workflows.
- Incident closure remains a separate decision requiring supported RCA findings, CAPA disposition, residual-risk acceptance, required approvals, and immutable incident audit history.

### Security, evidence, and governance
- Resolve actor identity, reviewer identity, permissions, and fund/tambon scope server-side. Do not trust client-supplied actor, role, scope, outcome, or evidence references.
- Verify that evidence is authentic, accessible within scope, version-pinned, and not under a conflicting legal hold. Record evidence references and verification outcomes without copying sensitive contents into logs.
- Append immutable events for review creation, evidence checked, outcome, reviewer sign-off, follow-up assignment, re-review, and supersession. Include actor, timestamp, reason, scope, evidence references, outcome, and correlation ID.
- Fail closed when identity, reviewer independence, evidence verification, audit integrity, or authority cannot be established. Do not represent an unverified result as effective.
- Apply privacy, retention, legal-hold, chain-of-custody, and backup controls to review records and evidence references.

### Acceptance gate
Production enablement requires an approved CAPA policy, measurable acceptance criteria, independent-review authority matrix, server-side scope and authorization, immutable append-only review history, evidence verification, follow-up ownership and scheduling, recurrence handling, residual-risk acceptance, and end-to-end effectiveness drills. This contract does not authorize Production writes, source incident closure, actual corrective actions, deployment, or receipt issuance.


## 31. Governance & Approval Workflow

The Governance & Approval Workflow Center is a proposed approval register that coordinates decisions across Incident, RCA, CAPA planning, CAPA effectiveness, and incident-closure recommendations. The current UI uses synthetic fixtures and browser memory only. It does not grant real approval authority or mutate source records.

### Request types and lifecycle
- Support distinct request types: independent RCA review, CAPA plan approval, CAPA effectiveness sign-off, and incident-closure recommendation. Each request must link to the relevant incident and, where applicable, the RCA, CAPA action/version, evidence references, fund/tambon scope, severity, requester, owner, and decision criteria.
- Proposed lifecycle: Draft → Submitted → In review → Approved / Rejected / Changes requested. A changes-requested item may be resubmitted as a new decision event. Approved and rejected decisions are terminal for that request version; a materially changed proposal requires a new linked version/request rather than rewriting the prior decision.
- Every transition records actor, timestamp, action, reason, evidence references, request/version ID, scope, outcome, and correlation ID. Decision history is append-only. Corrections are new linked events and must not erase prior decisions.
- A request to recommend incident closure is not incident closure. The incident's own authorized closure workflow remains separate and must verify RCA findings, CAPA disposition, residual-risk acceptance, required authority, and immutable incident audit.

### Separation of duties and authority
- The requester must not approve their own request. The RCA investigator must not independently approve their own RCA findings. The CAPA owner must not approve the CAPA plan or certify its effectiveness.
- High/critical incidents require an independent reviewer and any additional records/security owner approval specified by the approved authority matrix. Severity does not itself grant authority.
- Approval requires documented criteria, a reasoned decision, and verified evidence references appropriate to the request type. CAPA effectiveness approval requires evidence demonstrating the stated acceptance criteria; completion claims alone are insufficient.
- Rejection and changes-requested decisions require explicit reasons and, where relevant, remediation criteria, owner, and due date.
- Admin privileges do not bypass scope, separation of duties, evidence verification, reason capture, or audit controls. Production authority is resolved server-side from the authenticated actor, capabilities, fund/tambon scope, and approved delegation—not from client-submitted identity fields.

### Data integrity, privacy, and integration
- Keep approval requests and decisions separate from source Incident, RCA, CAPA, member, finance, receipt, and evidence records. Do not allow this center to close incidents, alter RCA findings, edit CAPA outcomes, issue receipts, change balances, or modify evidence.
- Pin source record versions and evidence references at submission and revalidate them at decision time. If a source version changes, evidence is unavailable, a legal hold conflicts, or audit recording fails, pause/fail closed and require a new review.
- Append immutable audit events for creation, submission, review start, approval, rejection, changes requested, resubmission, supersession, and withdrawal. Include actor, timestamp, reason, source/version references, scope, outcome, and correlation ID; never copy private document contents, national identifiers, credentials, tokens, or signed URLs into logs.
- Integrate with Incident Review, RCA, CAPA Effectiveness, User Access Administration, Security Monitoring, Document Access Audit, Legal Hold, Evidence Chain of Custody, and Notification & Task Center. Enforce least privilege and privacy by fund/tambon scope and member self-only rules where applicable.
- The browser Sandbox is not a secure approval mechanism. Client-side checks are illustrative only and can be bypassed. Production must verify identity, authorization, reviewer independence, source versions, evidence integrity, legal-hold state, and append-only audit server-side for every operation.

### Acceptance gate
Production enablement requires an approved authority/delegation matrix, request/version model, server-side state machine and authorization, independent-review rules, verified evidence and source-version pinning, immutable decision history, notification/acknowledgement, legal-hold and retention integration, failure handling, and end-to-end tests for each request type and scope. This contract does not authorize Production writes, incident closure, evidence modification, financial changes, receipt issuance, deployment, or merge.


## 32. Approval Authority Matrix & Delegation

This center defines a proposed authority matrix and a controlled, time-bounded delegation register for Governance requests. It is a policy design and browser-only Sandbox. It does not grant real permissions, create accounts, or authorize Production actions.

### Authority matrix
- Maintain a versioned matrix by request type, action, role/capability, fund scope, tambon scope, severity tier, required co-approval, and separation-of-duties constraints.
- Proposed role mapping for review: Reviewer for independent RCA review and CAPA effectiveness; Approver for CAPA plan and incident-closure recommendation; Admin may administer the workflow and may act in an approval seat only when the same independence and scope checks pass. Registrar, Treasurer, Auditor, and Member do not gain Governance approval authority by default.
- High/critical matters require independent review and additional co-approval where the approved policy requires it. A single user must not satisfy two required approval seats. Admin status does not bypass requester, investigator, CAPA-owner, evidence, scope, or dual-control constraints.
- The matrix must be approved by the organization’s designated governing authority before Production use. The Sandbox table is illustrative and not an adopted legal or organizational policy.

### Delegation lifecycle and constraints
- A delegation request is limited to one request type, one fund scope, one tambon scope (or explicitly all tambons only when the delegator has verified authority across all of them), one named delegator, one named delegate, a start/end date, and a documented reason.
- Proposed lifecycle: Draft → Submitted → Active / Rejected → Revoked / Expired. Every transition is a separate append-only event. Revisions create a new linked delegation request; they do not overwrite prior approval or revocation history.
- Delegator and delegate must be different identities. Approval must be performed by a separately authorized actor who is neither delegator nor delegate. Revocation requires the delegator or an independently authorized administrator and a reason.
- Delegation cannot create or elevate a role, add capabilities the delegate does not already possess, expand the delegator’s verified fund/tambon scope, exceed the delegator’s own authority, or be sub-delegated. It is valid only for the specified request type, scope, and effective dates.
- A delegated actor remains subject to all separation-of-duties rules. Delegation cannot permit a requester to approve their own request, an investigator to approve their own RCA, or a CAPA owner to approve their own plan/effectiveness result. High/critical dual-control requirements remain in force.

### Backend authorization and audit
- Resolve actor identity, active account status, base role, capabilities, scope, authority-matrix version, delegation status, and effective time server-side for every action. Never trust client-side role labels, actor text fields, dates, or scope values.
- Check that the delegator has the authority being delegated and that the delegate has the required base capability and scope. Check for overlapping/conflicting delegations, account suspension, revoked authority, and policy version changes at decision time.
- Record immutable events for delegation creation, submission, approval, rejection, activation, expiry, revocation, and attempted use. Include actor, delegation ID/version, matrix version, request type, fund/tambon scope, effective dates, reason, outcome, and correlation ID.
- Fail closed when identity, authority, scope, effective date, independence, audit integrity, or policy version cannot be verified. Notify the relevant parties through the controlled Notification & Task Center; do not expose details beyond authorized scope.
- Provide periodic review and automatic expiry checks in the backend. The Sandbox's date/status display does not run scheduled expiry or revoke actual access.

### Acceptance gate
Production enablement requires formal approval of the authority matrix, server-side policy versioning, role/capability and scope checks, delegation approval and revocation endpoints, effective-date enforcement, conflict detection, separation-of-duties and dual-control tests, immutable audit, notifications, and end-to-end security testing. This contract does not authorize Production permission changes, account creation, deployment, merge, or live Supabase writes.


## 33. Workflow Automation & Escalation Center

This module defines configurable workflow reminders and escalation policy. The current implementation is a browser-memory Sandbox with synthetic records only; it does not schedule background jobs, deliver messages, or change source workflows.

### Rule configuration
- A rule identifies one trigger (pending review, pending approval, changes requested, missing evidence, overdue, or high/critical incident), target role/owner, fund scope, tambon scope, provisional SLA duration, cooldown, and enabled/disabled state.
- SLA and cooldown values are configurable proposals. They are not official organizational deadlines until formally approved by the governing authority and documented in policy.
- Welfare fund is collection-only in the current business process. Automation may track collection tasks only; it must not create application submission, review, or approval work for the welfare fund.
- Rule changes require an authorized administrator, documented reason, versioning, and audit in Production. Sandbox toggles and rule creation are local demonstrations only.

### Escalation and notification behavior
- Proposed levels: initial responsible owner, role supervisor/workflow owner, then Admin or independent reviewer according to the approved authority matrix and severity. Escalation is a notification/routing event only; it never grants approval authority or changes the source request, Incident, RCA, CAPA, member, finance, or receipt record.
- Apply an idempotency key per case, rule, and escalation level. Enforce the rule cooldown to prevent repeated duplicate notifications. Production must use durable queue/outbox processing, retry policy, delivery receipts, dead-letter handling, and monitoring.
- Distinguish queued, simulated, sent, delivered, failed, and acknowledged states. The Sandbox uses only “queued/simulated”; it does not claim LINE, email, SMS, or Push delivery.
- Notifications must be scoped to authorized recipients and contain minimal metadata. Do not include national identifiers, private document contents, credentials, access tokens, or signed URLs.

### Case lifecycle and controls
- Track source task/request reference, rule/version, fund/tambon scope, responsible role/user, due date, escalation level, status, and append-only event history.
- Require actor and reason for acknowledgement, escalation, pause, and resolution. Resolution also requires a result/evidence reference or documented outcome; it closes only the tracking case and never closes the source workflow.
- A closed tracking case is immutable. Reopening must create a new linked tracking case/event rather than erase the prior history.
- Prevent escalation beyond the configured maximum level. Paused cases must not generate reminders until an authorized resume event is recorded. The Sandbox intentionally does not implement a scheduler or automatic pause/resume.
- Validate source reference, current source state, account, role, fund/tambon scope, and authority server-side. If identity, source state, policy, audit, or notification service is unavailable, fail closed for sensitive transitions.

### Production acceptance gate
Production requires approved SLA and escalation policy, server-side rule administration, scheduler/queue/outbox, idempotency and cooldown enforcement, recipient scope validation, delivery telemetry, immutable audit, pause/resume and reopen controls, incident severity routing, welfare collection-only constraints, privacy review, and end-to-end failure/retry/concurrency tests. This contract does not authorize Production writes, external notifications, Merge, Preview, or Deploy.


## 34. System Integration & API Readiness Center

This module is a design and readiness register, not an implementation or health check of live endpoints. Any route names shown in the Sandbox are proposed API shapes only and must be reconciled with the existing production application, database schema, authentication model, and migration history before implementation.

### API contract baseline
- Use a versioned API namespace and a consistent response envelope. A recommended success envelope is `{ data, meta, request_id }`; a recommended error envelope is `{ error: { code, message, details }, request_id }`. Do not expose stack traces, secrets, SQL, private identifiers, or internal authorization details.
- Validate request schemas server-side, reject unknown or malformed state transitions, normalize dates/time zones, and return stable machine-readable error codes.
- Derive actor identity from the authenticated server session/token. Derive role, capability, fund scope, and tambon scope from trusted authorization data; never trust browser-supplied identity or scope.
- Apply idempotency keys to non-repeatable writes, optimistic concurrency/version checks to mutable records, transaction boundaries to financial operations, and correlation IDs across service boundaries.
- Keep API contracts backward-compatible through explicit versioning and migration plans. Document ownership, read/write boundaries, pagination, filtering, rate limits, retry semantics, and data classification for every endpoint.

### Module integration boundaries
- Members: member identity/profile and scoped read/write operations; member self-service must remain self-only.
- Applications: enforce same-fund duplicate blocking, cross-fund warning behavior, source-version validation, state-machine transitions, and independent review/approval. Welfare application commands remain disabled while the welfare fund is collection-only.
- Finance and receipts: preserve ledger traceability, transactional posting, idempotent payment writes, controlled receipt numbering, void/reissue authorization, and reconciliation. Receipt sequence scope must be formally decided before production use.
- Governance: enforce authority matrix, separation of duties, evidence/source-version revalidation, independent co-approval where required, and immutable decision events.
- Documents/evidence: enforce scoped access, version/hash integrity, chain of custody, retention, and legal hold.
- Notifications: use a transactional outbox/durable queue, idempotent delivery, recipient scope checks, retry/dead-letter handling, and distinct queued/sent/delivered/failed/acknowledged states.

### Readiness and acceptance gates
- Confirm the existing Production schema and migrations before creating or changing tables. No destructive migration, seed, reset, or bulk update is authorized by this contract.
- Build contract tests, integration tests, authorization negative tests, concurrency/idempotency tests, financial reconciliation tests, evidence integrity tests, and failure/retry tests in a non-production environment with synthetic data.
- Confirm backup/restore, rollback, monitoring, alerting, incident response, and operational ownership before cutover.
- Obtain explicit owner approval for the API inventory, schema changes, security review, UAT, and deployment plan. A checked Sandbox readiness item is not evidence of actual system completion.
- This contract does not authorize Production Supabase writes, API deployment, data migration, external notification delivery, Merge, Preview, or Deploy.


## 35. Backend & Database Integration Blueprint

The backend integration blueprint is grounded in a read-only inventory of the existing Supabase project. It is a design artifact only; no production SQL, schema, data, Auth, Storage, Edge Function, Preview, Merge or deployment changes are authorized by it.

### Existing schema reuse
- Reuse the existing `v67_tambons`, `v67_members`, `v67_profiles`, `v67_funds`, `v67_member_funds`, `v67_applications`, `v67_payments`, `v70_donations`, `v67_claims`, `v67_expenses`, `v67_documents`, `v67_approval_requests`, `v67_audit_events`, `v67_notification_outbox`, `v67_member_portal_*`, and `v70_sync_operations` objects.
- Do not create parallel member, fund, application, payment, receipt, audit, or notification tables until the code-to-schema mapping proves a genuine gap and the owner approves it.
- Preserve the distinction between `v67_payments` and `v70_donations`; receipt sequence scope remains unresolved.
- Keep welfare application operations disabled while the welfare process is collection-only.

### Integration controls
- Browser payloads are untrusted. Resolve identity, role, capability, fund/tambon scope and member ownership server-side.
- Use transactional/idempotent financial operations, optimistic concurrency, immutable audit events and a transactional notification outbox.
- Keep member portal credential/session/event tables denied to direct browser access; custom Edge Function authentication must receive explicit security tests.
- Verify storage privacy, function grants, API exposure, backup/restore, and policy behavior before implementation.

### Security review gate
- Security Advisor reported one callable `SECURITY DEFINER` member-fund correction function; its inspected body enforces Admin identity, a reason, stale-value checks and a transactional audit event. Verify exact grants and negative tests before production integration; do not change grants from this Sandbox.
- Advisor reported leaked-password protection disabled; assess and test sign-in/reset impact in non-production before an approved Auth setting change.
- Advisor reported RLS-enabled tables without policies in the `maintenance_backup` schema; keep it unexposed and verify grants rather than adding permissive policies.
- The `member-portal` and `admin-users` Edge Functions use `verify_jwt=false` with custom authentication logic. Preserve the protocol until reviewed; test invalid tokens, inactive users, scope, CORS and rate limits.

### Acceptance gate
Complete code-to-schema mapping, original application-field mapping, storage/function grant review, non-production authorization-negative tests, financial concurrency/idempotency tests, audit/outbox tests, backup restore and rollback rehearsal. No Production schema/data changes, Merge, Preview or Deploy follow from this blueprint.


## 36. Code-to-Schema Mapping and Integration Blockers

The Production V100 source and Rebuild V1 prototype have been inspected against the live Supabase schema.

- Production V100 reads normalized V67/V70 tables through a read-only adapter. It also contains a legacy KV read fallback for Admin when normalized member/application tables are empty. Legacy KV synchronization is explicitly disabled.
- Rebuild V1 currently contains nine synthetic page sections and browser-memory fixtures only. It has no live Supabase/Auth/Edge Function connection.
- The V67 adapter selects raw `v67_applications.applicant_data` JSONB into the browser and also selects member date of birth, phone, address and notes. This is a known broad PII projection; do not copy it into Rebuild. Replace with narrow server-side DTOs and purpose-bound detail reads.
- `v67_applications` has no top-level fund_id and no unique same-member/same-fund active-application constraint. Existing RLS policies scope by tambon/permission but do not enforce cross-fund warning or welfare collection-only restrictions. Application writes remain blocked until fund identity and concurrency-safe duplicate enforcement are designed.
- The private `docs` bucket has role-based Storage policies that do not visibly bind each object path to the scope of a `v67_documents` row. Metadata RLS does not automatically protect the Storage object itself.
- `v70_sync_operations` has a unique user/operation-key index, but the Edge Function's ledger write, domain write and ledger finalization are separate requests, not one transaction.
- `v67_payments.receipt_no` is unique within payments; `v70_donations.receipt_no` has no equivalent unique index in the inspected index inventory. Do not reset or redesign numbering until both sources and numbering scope are reconciled.
- The active `v67-user-admin` function checks `v67_profiles`; the legacy `staff-admin` function checks Auth app_metadata. New work must use the single approved authority source.

No Production write, schema change, policy change, Storage change, Auth change, Preview, Merge or Deploy was performed.
