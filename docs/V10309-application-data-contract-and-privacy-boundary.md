# V103.09 — Application Data Contract and Privacy Boundary

Status: documentation-only, source-based design contract. Baseline: `main` at `6e4c34292fd606821857a7b3982891c6caeef0de`. This document does not move, delete, rewrite, migrate, or certify any Production application data.

## 1. Purpose and decision

The user's application records must remain in their existing system of record. This work defines how future screens and services should read and protect them; it does not change where they are stored.

**Decision: preserve `public.v67_applications` and its existing rows.** Do not migrate or split `applicant_data` merely to implement role-scoped reads. First establish a backward-compatible, server-authorized read path, verify the exact legacy data shape, and prove parity for the original application form and historical records.

Production staff login remains Admin-only until the role-specific loader, server authorization, privacy-minimized DTOs and runtime tests are implemented and approved.

## 2. Source facts confirmed in repository

### 2.1 Normalized application row

The current browser adapter explicitly selects this projection from `v67_applications`:

```text
id, legacy_id, application_no, applicant_member_id,
applicant_data, tambon_id, status, submitted_at,
decided_at, decision_note, created_at, updated_at
```

The adapter then maps:
- `legacy_id || id` to the legacy application identifier;
- `id` to the remote normalized row identifier;
- `application_no` to the visible application number;
- `applicant_data || {}` to the legacy UI's full `data` object;
- `applicant_member_id` through the member identity crosswalk;
- `tambon_id` is selected from the row, but the current adapter mapping does not attach an explicit exact-fund assignment to the application.

The source comment in `index.html` explicitly calls this a broad browser PII read and says it is not an approved privacy boundary or safe DTO. Read-only access is not automatically privacy-safe.

### 2.2 Existing application read policy

The repository migration `20261217074639_tighten_application_read_to_admin_and_scoped_registrar_20261217.sql` defines SELECT for:
- Admin; or
- Registrar with `applications.read` and `tambon_id = private.v67_profile_tambon()`.

This is evidence of a repository migration definition, not proof that the migration is applied in the deployed Production database. It is also not sufficient as the final authorization model for every future role/fund use case. V103.05's explicit-fund-assignment proposal must be reconciled with the application parent scope and business rules before any policy change.

### 2.3 Legacy UI expectations

The current application UI reads fields from `a.data` for:
- Applicant identity and contact/address data.
- ID-card number (masked by default; explicit reveal action records a PDPA audit event).
- Date of birth and age.
- Tambon and village details.
- Selected fund(s), application fee and payment state.
- Pair/couple application attributes.
- PDPA consent and notes.
- Beneficiaries, their prefix/name/relationship and masked identity values.
- Health declarations used by screening rules.
- Screening results and warnings.

The list is illustrative of currently referenced legacy fields, not a validated complete schema. Preserve the original application headings, field meaning, Thai labels and historical display semantics. V98 may guide layout/typography only; it is not a source of replacement application content.

### 2.4 Documents, signatures, timeline and versions

The normalized adapter currently initializes application objects with:
- `card: null`
- `docs: []`
- `sig: { applicant: null, officer: null, at: null }`
- `screen: null`
- `versions: []`
- `timeline: []`

The current UI can display attachments, signatures, timeline and versions from its application object, and can create a local officer-signature data URL in the legacy interaction path. The reviewed 17-table adapter list does not include `v67_documents` and does not reconstruct those application attachments/signatures/timeline/version objects from normalized resources.

Therefore this source review **cannot establish the authoritative storage location or completeness of historical application attachments, card images, signatures, timeline events or versions**. Do not infer that they are stored in `v67_applications`, `v67_documents`, Storage, or only in browser-local state without tracing the relevant migration, Edge Function and legacy import paths. This is an explicit investigation item, not a conclusion that files are missing.

## 3. Data classification and field-level access

Every application projection must be purpose-specific. Suggested classifications:

| Data class | Examples | Default handling |
|---|---|---|
| Operational locator | Application UUID, application number, status, submitted/updated timestamps | Available only within authorized application scope |
| Minimal queue identity | Display name or initials, application number, submission date, status | Only the minimum fields needed for assigned queue work |
| Personal identity | Full name, date of birth, phone, address, tambon/village | Registrar/authorized reviewer only when necessary; scope and audit |
| National ID | Full ID number, card image, last digits | Mask by default; reveal through separate capability, reason/purpose and immutable audit |
| Beneficiary data | Name, prefix, relationship, phone, identity details | Separate purpose-specific projection; no broad queue preload |
| Health declarations | Declared conditions and screening inputs | Highly restricted; return only required screening result to roles that do not need raw answers |
| Consent and notes | Consent evidence, free-text notes | Restrict; free text may contain unexpected sensitive data |
| Evidence and signatures | Card scans, supporting documents, applicant/officer signatures | Separate document/evidence authorization and signed retrieval; never inline in broad list |
| Decision/audit | Decision status, reason, actor, timestamp, history | Role-specific summary; full audit only through dedicated audit capability |

A role's permission to see a queue does not imply permission to see full applicant data, beneficiaries, health details, card images, signatures, or attachments.

## 4. Required read contracts

### 4.1 Application queue DTO

A server-side queue endpoint should return only:
- application ID and application number;
- status and submitted/updated timestamps;
- fund relationship summary only where the relationship is explicit and validated;
- the minimum display identity needed to distinguish records;
- queue-specific flags (for example, missing-field count or screening status) computed server-side without exposing raw health/ID values;
- explicit scope and completeness metadata.

It must not return raw `applicant_data`, full ID numbers, card images, beneficiary details, raw health declarations, document bodies, signatures, free-text notes or hidden legacy JSON.

### 4.2 Application detail DTO

A detail endpoint must:
- derive actor identity, role and capability from the verified server session;
- verify application access under the current application/fund/tambon authorization model;
- return only fields needed for the requested tab/purpose;
- return a distinct detail projection for form, screening, beneficiary, decision and history tabs;
- mask ID values by default;
- require a separate authorized reveal operation for full ID, with reason/purpose, actor-bound audit and rate limiting;
- avoid returning unrelated documents or raw evidence with the form DTO;
- return an explicit contract version and field-presence semantics so missing, null, empty and restricted values are not conflated.

### 4.3 Screening DTO

Screening should return:
- rule-set/version identifier and evaluated timestamp;
- pass/fail/review-required outcome;
- specific non-sensitive reason codes suitable for the role;
- no raw health declaration or full ID unless the actor has a separately justified capability.

A screening result must not be treated as a final membership decision. Existing business rules and Admin/authorized decision workflow remain distinct.

### 4.4 Document/evidence DTO

Document metadata and file bytes must be separated:
- metadata endpoint: document ID, parent application ID, document kind, safe display name, size, MIME type, created timestamp, status and integrity metadata;
- file retrieval: short-lived authorized URL or server-mediated stream after checking the application parent and document relationship;
- no permanent public URL;
- no client-controlled Storage path or arbitrary bucket/object key;
- no attachment access merely because a user can read the queue or application summary.

The actual current storage mapping must be established before implementation. The existence of a `v67_documents` table name in a system inventory is not proof that it contains all application evidence or that its Storage object policy is correct.

### 4.5 Decision and history DTO

Decision operations must be server-side and atomic with:
- current status/version precondition;
- actor-bound idempotency key;
- required capability and scope validation;
- decision reason where required;
- immutable audit event;
- membership creation/linkage only after approved business conditions are met;
- conflict response if the application changed after it was loaded.

History must not be fabricated from local UI arrays. Identify the authoritative event/version source and preserve historical chronology before replacing the legacy UI path.

## 5. Authorization model

Before non-Admin application access is enabled, resolve and implement all of the following:

1. Role capability: e.g. `applications.read`, `applications.detail.read`, `applications.id.reveal`, `applications.documents.read`, `applications.decide`, `applications.export`.
2. Application parent scope: application tambon and any applicable registration unit.
3. Exact fund relationship: determine whether each application is associated with one fund, multiple funds, or a registration program distinct from the financial fund. Do not infer fund assignment from tambon equality.
4. Staff assignment: non-Admin must have an explicit active assignment to the exact authorized fund/program scope where applicable; central fund is not an implicit grant.
5. Member relationship: applicant/member identity does not grant staff access and must not be accepted as proof of identity.
6. Admin override: Admin retains full access, with reason and audit for sensitive reveal, correction, export and cross-scope operations.
7. Legacy/null scope: records with missing, ambiguous or unmapped fund/tambon identity are Admin-only until reconciled; do not silently assign them.
8. Revocation: re-check on every detail, reveal, file download and decision operation; cached DTOs do not survive role/assignment revocation as authority.

The existing Registrar same-tambon SELECT policy is a current repository artifact to review, not permission to enable all Registrar access. Any new policy must be additive only after a migration plan, negative tests and explicit approval; never weaken existing Admin-only login gate by assumption.

## 6. Backward compatibility and preservation

- Keep the existing `v67_applications` rows and IDs intact.
- Do not rewrite `applicant_data` until a complete schema inventory, lossless mapping and rollback strategy are proven.
- Preserve legacy application numbers, statuses, timestamps, decision notes, applicant-to-member links and historical records.
- Preserve original application form headings, field names/meaning and historical print format.
- Do not replace original form content with V98 sample data.
- Do not generate fake attachment/signature/timeline records to fill gaps.
- Do not treat an empty attachment array from the adapter as proof that no historical attachment exists.
- Do not renumber applications or change the application number sequence.
- Read-only migration shadowing, if later approved, must be lossless and dual-read compared before cutover; no destructive cutover in this contract.

## 7. Test matrix required before release

### Privacy and authorization
- Admin can read all approved application records and detail tabs.
- Registrar sees only explicitly assigned application scope and only permitted projections.
- Same tambon but unassigned fund/program remains denied.
- Another tambon's application remains denied.
- Collector/Treasurer/Auditor/Executive/Member cannot inherit Registrar access.
- Queue list does not contain raw `applicant_data`, full ID, beneficiary, health, card image, document body or signature.
- Direct API call, altered route, altered application ID, forged role, forged fund ID and stale cached drawer are denied.
- ID reveal requires separate permission, purpose/reason, audit and is not cached into the normal DTO.
- Document download rechecks parent application access and document ownership.
- Expired session or revoked assignment cannot read, reveal, download, export or decide.

### Data integrity and parity
- Compare record counts and stable application IDs before/after any future read-path replacement.
- Verify all statuses, timestamps, decisions and member links.
- Compare representative original paper, scan, camera, upload and reader-originated application records.
- Validate Thai ID masking/reveal and Buddhist date display without modifying stored values.
- Validate beneficiary prefixes, names, relationships and multiple-beneficiary cases.
- Validate couple/pair application links and separate fund conditions.
- Validate screening output against the approved rule-set version.
- Verify original application print layout and content.
- Reconcile document, card, signature, timeline and version counts against the true source before asserting completeness.
- Verify pagination completeness; partial reads must never appear as empty or complete.

### Audit and operations
- Every sensitive read/reveal/download/export and every decision is auditable with actor, purpose, target, time and outcome.
- Audit failure blocks sensitive reveal/decision where the operation requires an audit record.
- Retries are idempotent and do not duplicate decisions or membership creation.
- No raw PII is emitted to browser console, analytics, logs, error telemetry or URLs.

## 8. Investigation backlog before runtime implementation

P0:
1. Trace all migrations defining `v67_applications`, its constraints, indexes, grants and RLS policies.
2. Trace all Edge Functions and sync/import paths that write or map application records.
3. Trace `v67_documents` schema, parent relationships, Storage buckets, object naming, upload/download functions and Storage RLS.
4. Trace legacy KV/local import/export format for application card images, documents, signatures, timeline and versions.
5. Establish whether the current Production database has applied the cited application-read policy; do not query Production without explicit authorization.
6. Determine the canonical application-to-fund/program relationship and historical null/unmapped cases.
7. Build a field inventory from actual legacy records using a safe synthetic/disposable dataset; do not expose real PII in the development process.

P1:
8. Define queue/detail/screening/document/decision DTO schemas and versioning.
9. Implement server-side read and append-only audit boundary in a disposable environment.
10. Add negative authorization and Admin parity tests.
11. Validate original form print parity and historical record completeness.
12. Only then propose a controlled Preview, with explicit approval.

## 9. Explicit non-authorization

This document is a design artifact only. It does not:
- move, delete, rewrite, mask in storage, backfill, export or migrate any real application row;
- change `v67_applications`, `applicant_data`, `v67_documents`, Storage objects or buckets;
- change SQL, schema, migrations, RLS, grants, Edge Functions, Auth, secrets or role assignments;
- enable Registrar or any other non-Admin Production staff login;
- enable application writes, approvals, exports or document downloads;
- initiate live Supabase queries, Vercel Preview, Deploy, Merge or Production operations.

**No Merge, Preview or Deploy is requested.** Preserve all existing application data until a separately approved, tested implementation is ready.
