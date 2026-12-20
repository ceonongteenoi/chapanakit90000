# V103.11 — Application Lifecycle Read/Write Contract

Status: repository-only lifecycle audit and implementation contract. No runtime code or data changed.

Baseline: main at 6e4c34292fd606821857a7b3982891c6caeef0de.
Related: V103.09 application data/privacy contract; V103.10 evidence source trace; V100.95 browser PII inventory; V100.96 application read boundary.

## 1. Executive conclusion

The reviewed repository has a split application lifecycle, not one complete connected flow:

- The legacy intake UI creates and edits an application object in browser state.
- In non-Production mode, save() serializes the entire state S into browser localStorage.
- In Production mode, save() returns false; it does not persist the form to browser storage.
- The normalized Supabase adapter reads v67_applications, including the entire applicant_data JSONB, and maps it into the legacy UI object.
- That adapter does not reconstruct card image, attachments, signatures, screening snapshot, versions, or timeline.
- The frontend v70SyncRequest explicitly excludes the application entity, so the application form does not call that normalized write transport.
- The checked-in v70-sync Edge Function has an application insert/update allowlist, but its existence does not mean the UI uses it or that the lifecycle is safe/atomic.

**Release implication:** do not tell staff that an application has been durably written to normalized Supabase merely because the UI shows a success toast or opens the review drawer. The reviewed source does not establish a connected Production application-write path from this form.

## 2. Source-confirmed lifecycle

### 2.1 Intake and draft/submit

The reviewed saveApp(status) flow:

1. Calls collect() to create applicant data.
2. Calls validate(); some missing-document, consent, signature and beneficiary conditions are soft warnings appended to notes rather than blockers.
3. Clones the current card state and document list.
4. If a card image exists and there is no kind=card document, inserts a card document into docs.
5. On edit, mutates the existing S.apps object: replaces data, card, docs, status, updatedAt and screening; updates applicant signature; appends a version and timeline entry.
6. On create, allocates a local application number and creates an object with data, card, docs, signature, screening, versions, timeline, decision and linkage fields.
7. Calls reindex(), audit(), notification helper note() for submitted items, then save().

The local application object therefore has richer lifecycle state than the normalized v67_applications row and its current browser adapter projection.

### 2.2 Browser persistence

The repository source confirms:

- save() returns false immediately when APP_IS_PRODUCTION is true.
- In non-Production mode, save() serializes the complete S object to localStorage.
- The complete state may contain applicant data, card data URLs, attachment data URLs, signatures, versions, timeline, beneficiaries and other PII.
- Browser-local persistence is not a shared multi-user database and is not a Production server-side write contract.
- Backup/restore and undo paths can also retain/copy the wider state; they need separate privacy and recovery controls.

Do not solve this by simply deleting fields from localStorage: the existing form, duplicate checks, editing, print, review and recovery flows depend on parts of the legacy object. Replace the whole lifecycle with a compatible server-side contract first.

### 2.3 Normalized read path

The current V67Adapter.load():

- Reads v67_applications with an explicit projection that includes raw applicant_data.
- Maps legacy_id || id to the legacy UI application ID and keeps the normalized UUID as remoteId.
- Maps application_no, timestamps, status, applicant_data and applicant_member_id.
- Maps normalized statuses for the legacy UI: submitted → pending, under_review → returned, and cancelled → withdrawn.
- Initializes card:null, docs:[], sig:{applicant:null,officer:null,at:null}, screen:null, versions:[], and timeline:[].

The empty/default values mean that this projection does not hydrate those legacy UI evidence/history fields. They do not prove that historical evidence is absent elsewhere.

The source itself labels the broad applicant_data read as an unsafe PII boundary. It must be replaced by purpose-specific server DTOs before non-Admin staff access is considered.

### 2.4 Normalized write path

The repository contains two distinct facts:

- supabase/functions/v70-sync/index.ts defines an application entity with insert/update field allowlists and normalized status values.
- The browser v70SyncRequest client allowlist contains member, payment, expense, claim, member_fund, beneficiary and donation, but not application. Existing regression tests explicitly assert that application is excluded.

Therefore the current intake form is not connected to that Edge Function write path. Do not add application to the client allowlist as a quick fix. The existing Edge Function path still needs review for application-specific authorization, exact fund/program binding, atomic audit, evidence handling, idempotency and transaction guarantees.

### 2.5 Status contract mismatch

The legacy UI submits a new application using pending and uses legacy labels such as returned and withdrawn. The normalized table/Edge Function contract accepts draft, submitted, under_review, approved, rejected and cancelled.

The adapter maps several normalized values back to legacy UI values, but the write-side mapping is not implemented by the browser transport. A future command must define one canonical transition map and preserve historical display semantics. Never send legacy pending directly to the normalized enum without an explicit validated mapping.

## 3. Canonical lifecycle contract

The future system should expose explicit server commands rather than allow the browser to write an entire application object.

| Command | Required behavior | Durable result |
|---|---|---|
| Create draft | Authenticate actor; validate minimum fields; allocate stable ID; record source/version; enforce fund/program scope | Draft row + immutable creation audit |
| Update draft | Require expected row version; validate field allowlist; preserve evidence references | Updated draft + version/audit |
| Submit | Revalidate business rules server-side; resolve duplicate identity/fund rules atomically; validate exact fund/program relationship; capture consent | Submitted status + timestamp + audit |
| Read queue | Server-authorized minimal DTO; no raw JSONB or evidence bytes | Scoped page with cursor/completeness |
| Read detail | Purpose-specific projection; recheck actor and parent scope | Minimized detail DTO |
| Read evidence metadata | Verify evidence parent is this application and actor has evidence capability | Metadata only |
| Download evidence | Reauthorize application and evidence relationship; short-lived signed URL or stream | No permanent public URL |
| Record screening | Use versioned server-side rule set; store outcome/rule version separately from decision | Screening result + audit |
| Decide | Require expected status/version, capability, scope, reason and actor-bound idempotency | Atomic decision, history and audit |
| Reopen/correct | Privileged command with reason; never silently overwrite prior decision/evidence | New version/history event |
| Export/print | Reauthorize and minimize output; audit sensitive exports | Purpose-bound artifact |

## 4. Application aggregate and evidence relationships

Preserve these as separate resources:

- Applicant form data and original Thai field meaning/labels.
- Application identity: normalized UUID, legacy ID and application number.
- Application-to-fund/program relationship: explicit and validated; never infer from tambon or display name.
- Card image evidence.
- Supporting attachments (image/PDF), with stable metadata and private bytes.
- Applicant signature and officer signature as distinct evidence/attestation records.
- Screening outcome and rule-set version.
- Decision record, reason, actor and timestamps.
- Append-only version/history/timeline.
- Applicant-to-member link and later membership creation.
- Audit events for sensitive reads, reveals, downloads, exports and mutations.

Evidence must use stable IDs and explicit parent relationships. A card image may be displayed as a special category, but must not be duplicated into a second object unless a documented compatibility rule requires it. If legacy data has both card and a kind=card item, the migration/read adapter must deduplicate by stable identity/checksum without deleting the source.

## 5. Data integrity and concurrency rules

Every mutation must:

1. Resolve actor, role, capability, active status and exact fund/program assignment server-side.
2. Resolve the application and current lifecycle state server-side; never trust caller-supplied status or parent scope.
3. Require an expected version/updated timestamp for edits and decisions.
4. Validate a strict field allowlist and field-specific constraints.
5. Use an actor-bound idempotency key and payload hash.
6. Commit application mutation, version/history and required audit in one database transaction.
7. Resolve same-fund duplicate prevention atomically; preserve cross-fund warning behavior.
8. Preserve original form data and evidence references; never overwrite the only evidence copy.
9. Return a minimal result DTO, not the entire applicant JSONB.
10. Fail closed on unknown status, missing fund/program relationship, stale version, missing audit or incomplete evidence parent.

The current generic Sync ledger and business-table write are separate requests in the reviewed source. That is not proof of one atomic transaction for application write + history + audit. Use a dedicated transactional command or an equivalently proven database transaction boundary.

## 6. Read DTO contracts

### Queue DTO
Application ID/number, status, submitted/updated time, minimal display identity only where required, validated program/fund summary, and completeness/pagination metadata. No raw applicant_data, full ID, beneficiary, health, consent free text, signature or file bytes.

### Registrar detail DTO
Only fields needed for registration and correction. Mask national ID by default. Separate beneficiary, health and evidence sections. Recheck exact application/fund assignment on every request.

### Admin detail DTO
Admin retains full operational access. Sensitive reveal, cross-scope access, correction and export require purpose/reason and immutable audit. Admin access does not justify putting all PII in queue or shared client cache.

### Member-facing DTO
Only the authenticated member's own application status and approved minimal summary. Resolve identity from verified session/server mapping; date of birth or a short self-set code alone is not sufficient authentication.

## 7. Migration and read compatibility

- Keep v67_applications and all existing rows.
- Preserve id, legacy_id, application_no, status semantics, timestamps, decision notes and member links.
- Do not split or rewrite applicant_data until complete field mapping and reversible migration are proven.
- Preserve original application form headings, Thai labels, ordering, print layout and historical values.
- Use V98 only as layout/typography reference; never replace historical form content.
- Keep the legacy read-only fallback under its existing Admin gate until a parity-checked replacement exists.
- Do not interpret missing card/docs/sig/timeline/versions in the normalized adapter as proof of no evidence.
- Keep legacy docs/b/<hash> objects separate from normalized document IDs until an explicit mapping is verified.
- Never delete or rename legacy objects during read-path rollout.
- Dual-read comparison must report missing, extra, conflicting and unmapped fields without silently substituting empty values.

## 8. Acceptance and negative-test matrix

### Create/update/submit
- Create draft with minimum allowed fields; recover after reload from the approved server-side draft source.
- Update draft while preserving card and attachment identities.
- Submit validates hard business rules on server, not only browser.
- Missing soft paperwork is represented explicitly and cannot be confused with complete evidence.
- Same-fund duplicate blocked atomically under concurrent requests.
- Cross-fund duplicate produces warning, not a false block.
- Welfare fund remains collection-only and cannot become an application program.
- Two staff editing the same draft: stale version receives conflict; no silent lost update.
- Retry same idempotency key replays same result; changed payload with same key is rejected.
- Legacy-to-normalized status round trip preserves expected Thai UI labels.

### Read and privacy
- Queue DTO contains no raw applicant_data, full national ID, beneficiary PII, health details, consent free text, signatures or file bytes.
- Direct API call, forged application ID, altered fund ID, forged role, cross-tambon, same-tambon-but-unassigned, expired session and revoked assignment are denied.
- Admin can perform authorized operations with audit.
- Registrar receives only approved scoped DTOs.
- Other roles do not inherit Registrar access.
- Detail, evidence, reveal, export and print each reauthorize independently.
- Partial/error pagination cannot render as empty or complete.

### Evidence/history
- Card-only, attachment-only, both, multiple attachments, PDF, image, missing blob, wrong-parent and duplicate-card legacy cases.
- Applicant and officer signatures remain distinct and preserve timestamp/actor.
- Timeline/version order is stable and immutable.
- Failed upload/transaction leaves no false metadata and does not delete an existing object.
- Signed URL is private and expires; unauthorized cross-parent download fails.
- Legacy docs/b/<hash> references remain readable during transition.

### Parity and operational safety
- Compare stable IDs, counts, application numbers, statuses, timestamps, decision data and member links.
- Compare original application print form content and Thai labels.
- No real PII in logs, browser console, analytics, URL, test fixtures or public artifacts.
- Run with synthetic data in an approved disposable Supabase environment; do not use Production data for tests.

## 9. Recommended implementation sequence

1. Reconcile V103.10 evidence trace with this contract.
2. Create source-level lifecycle tests for the existing legacy object contract and status translation.
3. Define dedicated SQL/RPC transaction design for draft, submit, edit, decision, version and audit.
4. Define explicit application-to-fund/program relationship and historical reconciliation.
5. Implement server-side minimal queue/detail DTOs and audited sensitive-read operations.
6. Implement evidence reservation/upload/download using explicit application parent binding, retaining legacy read compatibility.
7. Add disposable integration tests for RLS/JWT/Storage, concurrency, idempotency, rollback, privacy and Admin parity.
8. Only after passing tests, prepare a separate runtime implementation proposal and request explicit approval before Preview/Deploy.

## 10. Explicit non-actions

- No live Supabase query, Production data read or mutation.
- No application, member, fund, payment, evidence or audit rows changed.
- No SQL, schema, migration, RLS, Storage policy/object, Edge Function, Auth, secret, role or permission changed.
- No frontend runtime code changed.
- No application writes enabled and no non-Admin Production login opened.
- No Preview, Deploy, PR or Merge created.

**This is a source-grounded implementation contract, not a claim that the application lifecycle is already connected or secure.**
