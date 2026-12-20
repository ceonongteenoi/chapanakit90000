# P0 Backend Remediation — Implementation Specification

**Status:** Engineering specification only — NOT implemented or deployed.  
**Target branch:** `rebuild/parallel-v1-blueprint`  
**Production safety:** No Production SQL, RLS, Storage, Edge Function, Auth, secret, or data changes are authorized by this document.  
**Staging:** Not created. All runtime integration tests remain blocked until an isolated test environment is available.

## 1. Objective and release gate

Convert the P0 findings in `P0-SECURITY-REMEDIATION-PLAN.md` into implementation-ready work packages. The release gate is **NO-GO** until each P0 item has an implementation, automated negative tests, positive-path tests, and evidence from an isolated environment.

Do not treat a passing static review as proof of runtime authorization. Do not test write paths against Production.

## 2. Work package A — application workflow boundary

### Finding
The `v70-sync` generic sync endpoint includes the `application` entity. Generic field updates must not be able to alter workflow-owned fields or replace authoritative applicant data.

### Required changes
- Remove `application` from generic client-writable entity/field combinations unless a field is explicitly classified as a safe draft field.
- Deny generic writes to `status`, `submitted_at`, `decided_at`, `decision_note`, reviewer/approver identity, and authoritative applicant identity fields.
- Implement dedicated commands for draft save, submit, return-for-correction, approve, reject, and withdraw. Expose only commands supported by the current business rules.
- Derive actor identity from the verified session. Derive fund/tambon scope from trusted profile/assignment records, never from client-supplied role or scope.
- Validate allowed state transitions on the server. Lock the target row during transition and use an expected-version check to prevent stale updates.
- Require a reason for rejection, correction, withdrawal, and administrative correction. Persist actor, action, timestamp, reason, previous state, new state, and correlation/idempotency key in the same database transaction as the state change.
- Keep duplicate detection scoped: block duplicate membership/application within the same fund; cross-fund matches produce a warning and do not automatically block.
- Do not introduce a first-class fund uniqueness constraint until the current JSONB/application-to-fund relationship has been reconciled and normalized.

### Acceptance tests
1. Generic sync attempts to change every workflow-owned field are rejected.
2. A member cannot submit or decide another member's application.
3. A reviewer cannot approve/reject; a treasurer cannot approve or manage roles.
4. A staff account outside the target fund/tambon scope is denied.
5. Invalid state transitions and stale expected-version writes are rejected.
6. A repeated idempotency key does not create a second transition or audit event.
7. A successful transition and its audit event commit or roll back together.
8. Same-fund duplicate is blocked; cross-fund duplicate returns a warning only.

## 3. Work package B — claims and expense workflow boundary

### Finding
Generic sync currently permits sensitive claim and expense workflow fields to be changed outside dedicated approval/payment operations.

### Required changes
- Remove claim/expense workflow entities from generic writable paths, or allow only explicitly safe draft fields.
- Protect claim status, approval identity/time, payout identity/time, expense status, approver, payer, and payment evidence fields.
- Provide separate server commands for submit, review, approve, reject, mark-paid, reverse, and archive as applicable to the existing schema and policy.
- Enforce separation of duties: the creator/requester cannot approve their own transaction; reviewer and treasurer permissions remain distinct; role assignments cannot be self-elevated.
- Require evidence references and reason codes for financial transitions. Validate evidence belongs to the same fund and transaction.
- Use immutable financial events or append-only audit records. Correct errors with reversal/adjustment entries; do not erase posted financial history.
- Make the financial state change and its audit/evidence linkage atomic.

### Acceptance tests
1. Generic sync cannot alter protected claim or expense fields.
2. Requester cannot approve own claim/expense.
3. Reviewer cannot mark a payment as paid; treasurer cannot approve or alter roles.
4. Out-of-scope actors are denied.
5. Duplicate payment command is idempotent.
6. Reversal preserves the original transaction and records a linked correcting entry.
7. Audit failure causes the financial state change to roll back.

## 4. Work package C — document upload and download authorization

### Finding
The private `docs` bucket policies validate broad role/bucket conditions but do not consistently bind an object to its `v67_documents` metadata and parent record scope.

### Required lifecycle
1. **Create intent:** authenticated caller requests an upload intent for a known parent record and document type.
2. **Authorize:** server verifies active profile, fund/tambon scope, parent-record access, permitted document type, and allowed upload state.
3. **Upload:** client uploads only to the server-issued object path; object path is opaque and bound to the intent.
4. **Finalize:** server verifies the stored object, actual MIME/type and size, expected path, parent scope, and metadata; then creates/finalizes the metadata record.
5. **Download:** server authorizes the requester against the metadata row and parent record before issuing a short-lived signed URL or streaming the object.

### Required controls
- Deny direct client-selected object paths and arbitrary metadata reassignment.
- Bind bucket, object path, parent record, uploader, fund/tambon scope, MIME type, and size to the upload intent.
- Configure explicit MIME allowlist and maximum file size after confirming supported real document types.
- Reject path traversal, mismatched metadata, unfinalized intents, expired intents, and objects with no authorized parent.
- Do not assume a private bucket alone provides row-level authorization.
- Define quarantine/retention handling before accepting untrusted file types. Do not silently delete evidence records.

### Acceptance tests
1. User cannot upload against another member's parent record.
2. User cannot overwrite or finalize another user's intent.
3. Object path cannot be changed after authorization.
4. MIME spoofing, oversized files, expired intents, and unfinalized objects are rejected.
5. Download by an out-of-scope actor is denied even when the object key is known.
6. A signed URL is short-lived and issued only after parent-scope authorization.
7. Metadata and object lifecycle failures leave no falsely finalized document.

## 5. Work package D — legacy administrative functions

### Finding
Legacy `staff-admin` and `admin-users` rely on `app_metadata` role authority rather than the active `v67_profiles` model.

### Required changes
- Inventory all callers and deployment dependencies before changing or disabling legacy functions.
- Establish one authoritative server-side role/scope resolver based on active profile and assignment records.
- Reject disabled, suspended, deleted, or unassigned profiles even if stale JWT/app metadata claims an administrative role.
- Do not accept role, fund, tambon, or target user scope as authoritative from request payload.
- Migrate callers to the authoritative resolver before retiring legacy endpoints.
- Preserve emergency recovery access through a documented, audited break-glass process; do not create a hidden bypass.

### Acceptance tests
1. Stale admin app_metadata cannot authorize a disabled profile.
2. A non-admin cannot self-assign admin via profile payload.
3. A user with no active fund/tambon assignment cannot access scoped records.
4. Break-glass access requires an explicit reason and immutable audit evidence.

## 6. Work package E — user administration and audit atomicity

### Finding
`v67-user-admin` performs Auth, profile, and audit operations across separate calls and does not reliably check the audit insert result.

### Required changes
- Move coupled profile/role/audit mutations into a database transaction behind a narrowly scoped server-side operation.
- Check every Auth/profile/audit result; return failure if required audit evidence cannot be persisted.
- Where Auth Admin API cannot participate in the database transaction, use a durable operation record/outbox with explicit pending/completed/failed states and reconciliation.
- Make retries idempotent and prevent duplicate invitations, role grants, or audit entries.
- Require reason and actor for role changes, suspension, reactivation, and account correction.

### Acceptance tests
1. A failed required audit write cannot be reported as a successful role change.
2. Retried requests do not duplicate role grants or invitations.
3. Partial Auth/profile operations are visible in a reconciliation queue.
4. Only active authorized admins can change another user's role.
5. Admin cannot silently remove or rewrite audit history.

## 7. Work package F — member portal PIN and session protections

### Required changes
- Replace non-atomic read-modify-write failure counters with an atomic database operation.
- Apply per-account and broader abuse controls; avoid exposing whether a member ID exists.
- Keep PIN verification server-side with the existing strong password-hash approach; never store plaintext PINs or return hashes.
- Revoke active sessions on PIN reset, account suspension, and relevant identity correction.
- Keep session expiry and idle timeout enforced server-side.
- Ensure rate-limit state cannot be reset by changing client IP or replaying a request.

### Acceptance tests
1. Concurrent invalid attempts increment the counter atomically.
2. Lockout/rate limits apply consistently under concurrent requests.
3. Responses do not reveal whether an ID-card number is registered.
4. Reset/suspension revokes existing sessions.
5. Expired and revoked sessions cannot access member data.

## 8. Database and policy implementation sequence

1. Produce a schema and policy dependency inventory from the current Production metadata using read-only access only.
2. Write versioned SQL migrations in the repository; do not execute them against Production.
3. Add new tables/columns only after a documented compatibility and backfill plan exists.
4. Design RLS for least privilege and bind document object access to metadata and parent scope.
5. Restrict SECURITY DEFINER functions: fixed search_path, minimal grants, explicit actor checks, input validation, and no public execution unless required.
6. Review grants and policies for anon/authenticated/service_role separately.
7. Add rollback/forward-fix notes and data-integrity checks to every migration.
8. Execute migrations and runtime tests only in an isolated database with synthetic data.

## 9. Release evidence required

For each work package, attach:
- source diff and migration version;
- positive and negative automated test results;
- role × action × fund/tambon authorization matrix;
- idempotency and concurrency test evidence;
- audit integrity verification;
- document access tests where applicable;
- deployment/version inventory;
- explicit statement that no Production data was used for test writes.

## 10. Current blockers and explicit non-actions

- No Staging branch exists; no Staging cost has been quoted or approved.
- No Production SQL or data mutation is authorized.
- No Production RLS/Storage/Edge Function/Auth/secret changes are authorized.
- No Vercel Preview, Merge, or Deploy is authorized.
- No live write-path test may be represented as completed.
- The existing schema has no first-class `fund_id` on the application record; do not add a same-fund uniqueness index until relationships are normalized and reconciled.
- The welfare fund remains collection-only: application submission, review, and approval workflows must remain disabled until the business owner explicitly changes that policy.

## 11. Definition of done

P0 is complete only when all P0 findings have been fixed in code and database policy, all acceptance tests pass in an isolated environment, audit records are transactionally reliable, and a human review confirms the diff is limited to the approved scope. Until then the release status remains **NO-GO**.
