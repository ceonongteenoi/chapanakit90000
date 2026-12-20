# P0 Security Remediation Plan — Isolated Non-Production Only

Status: **Implementation plan only. Not a migration and not executable against Production.**
Project: `yskgbuytmmwhpdgdvgzz`
Target code branch: `rebuild/parallel-v1-blueprint`
Prepared: 2026-12-20

## 1. Safety boundary and decision

This plan converts the read-only audit into a staged remediation sequence. It does not authorize or perform schema writes, Storage changes, Edge Function deployment, Auth configuration changes, Preview, Merge or Production deployment.

**Current decision: NO-GO for live Rebuild backend connection.** P0 items below must be implemented and proven in a separate Supabase staging project with synthetic data, before any request to touch Production.

Production remains the current source of truth. Do not reset sequences, rewrite historical data, bulk-delete records, or assume the existing backup schema is a verified recovery point. Before any future staging migration, export schema and metadata, verify backup restore in a disposable project, and record the rollback procedure.

## 2. Verified schema facts that constrain the fix

- `v67_documents` has `id, member_id, application_id, claim_id, document_type, storage_bucket, storage_path, mime_type, file_size, uploaded_by, created_at`; no observed lifecycle/status, quarantine, legal-hold or version column.
- Private Storage bucket `docs` currently has no configured `allowed_mime_types` or `file_size_limit`.
- Current Storage policies are `docs_read`, `docs_insert`, `docs_update`, `docs_delete`; they check bucket and role only, not a matching `v67_documents` record and its parent scope.
- Application rows have `applicant_data` JSONB, `status`, `submitted_at`, `decided_at`, `decision_note`; no first-class `fund_id` was observed. Do not add a same-fund uniqueness index until fund identity is normalized and historical rows are reconciled.
- Claims have `claim_status`, `approved_at`, `paid_at`; expenses have `status`, `approved_by`, `paid_by`.
- Existing RLS allows Treasurer/Admin delete on expenses and funds, and Admin delete on donations. The deployed generic `v70-sync` includes application, claim and expense workflow fields in its entity payload allowlists.
- Current migration history includes the V70 sync, application sync allowlist and recent Admin member-fund correction migrations. Do not re-run or rewrite those migrations; create a forward-only remediation after staging review.

## 3. P0-A — Documents: bind object access to authorized metadata

### Intended design

Use a **document-ID based server flow**, not arbitrary Storage paths supplied by the browser:

1. `document-upload-intent`: authenticate caller; resolve active `v67_profiles` role and tambon from the server; validate exactly one allowed parent relation (member OR application OR claim); verify the caller has upload capability for that parent; generate a random, non-guessable object key and short-lived upload authorization.
2. Upload into a private quarantine location or an untrusted staging prefix. Do not create a trusted `v67_documents` record yet.
3. Validate file size, MIME by content sniffing (not just browser header), allowed extension, file signature, and malware scan result. Reject mismatches.
4. `document-finalize`: verify the uploaded object matches the outstanding intent, re-check parent scope and actor, then atomically create the metadata record and mark the object trusted/available.
5. `document-download`: accept only document ID; load metadata, validate parent relationship and current caller scope, legal hold/retention state, then issue a short-lived signed download URL. Never accept a raw object path from the browser.
6. Delete/replace is a separate reasoned archival command. Preserve the original object and audit lineage when legal/financial evidence must be retained.

### Database and Storage changes to prepare in staging

- Add a private upload-intent record with unique object key, parent type/id, uploader, expiry, expected size/MIME, scan state and consumed timestamp. Keep it out of exposed schemas or explicitly deny API roles.
- Add document lifecycle metadata (for example pending, available, quarantined, rejected, archived) and a legal-hold indicator only after the retention owner approves exact semantics.
- Replace role-only object policies with policies that bind `storage.objects.bucket_id/name` to a matching authorized metadata/intent row. Keep the bucket private. Avoid direct client UPDATE/DELETE of trusted document objects.
- Prefer a server-mediated signed upload/download flow. If direct Storage RLS is retained, independently test object list, get, insert, update, upsert, move and delete operations; Storage SELECT can cover more than one operation, so use operation-aware helpers when separate list/read behavior is required.
- Set approved MIME allowlist and maximum file size at bucket level and enforce the same or stricter limits in the Edge Function.
- Never write Storage object metadata directly through SQL; use the Storage API.

### Acceptance / rollback

Pass: guessed path denied; same-role wrong-tambon denied; orphan object cannot be downloaded; unscanned object cannot be trusted; unsupported/oversized object rejected; legal-hold delete denied; Admin and Auditor only receive access consistent with approved purpose/scope. Test all operations using synthetic users in four tambon scopes.

Rollback: disable new upload/download routes and return to read-only document access; do not re-enable broad role-only object policies as a silent fallback. Keep existing objects untouched until a verified metadata-to-object reconciliation is complete.

## 4. P0-B — Application, claim and expense workflow state transitions

### Intended design

Generic CRUD sync must not set workflow state or decision attribution. Split commands:

- Applications: create draft, submit, request correction, accept/reject/close via a dedicated decision command.
- Claims: submit, validate, approve/reject, authorize payout, mark paid via separate commands.
- Expenses: create draft, submit, approve, pay, void/reverse via separate commands.

Each command must:
- authenticate a current Supabase user and active `v67_profiles` row;
- derive actor, role, tambon and permission server-side; ignore/reject client-supplied actor/role/tambon/approver/payer;
- validate current state and allowed transition; use `expected_version` or equivalent compare-and-set;
- enforce separation of duties (requester cannot approve own request; approver cannot pay their own approval where policy requires dual control);
- require reason/evidence for rejection, void, reversal or exceptional correction;
- record an immutable audit event in the same database transaction as the state change;
- use an idempotency key and return the prior result for an identical retry; conflicting payload under the same key must fail;
- reject welfare-fund application commands while that fund remains collection-only.

### Enforcement layers

1. Remove `status`, `submitted_at`, `decided_at`, `decision_note` from generic application writes; remove claim `claim_status/approved_at/paid_at` and expense `status/approved_by/paid_by` from generic sync writes.
2. Review and restrict direct Data API table UPDATE privileges for these workflow columns. A server-side Edge Function allowlist alone is insufficient if authenticated clients can update the same columns through PostgREST.
3. Add database-level transition guards so a direct REST request cannot bypass the workflow. Choose one reviewed mechanism: column-level privilege model with no broad table UPDATE grant, or a guarded transition function/trigger that accepts changes only from a hardened transaction context. Do not use a caller-settable custom GUC as a security boundary.
4. Dedicated command functions must use caller identity and enforce scope. If `SECURITY DEFINER` is required, place it in a non-exposed schema, set a fixed safe `search_path`, revoke default PUBLIC EXECUTE, grant only the intended caller, validate `auth.uid()` and active profile inside the function, and run advisors.
5. Do not add application duplicate constraints until a normalized, reconciled application-to-fund relation exists. The current application table lacks a first-class `fund_id`; JSONB parsing alone is not a safe uniqueness key.

### Acceptance / rollback

Pass: generic sync rejects workflow fields; direct PostgREST update of workflow columns is denied; invalid transitions and stale versions fail; requester self-approval fails; all four tambon scopes are enforced; welfare collection-only is enforced by server; audit failure rolls back the state change; duplicate command retry does not duplicate effects.

Rollback: disable the new transition endpoints and keep affected workflows read-only. Do not restore generic status writes.

## 5. P0-C — Financial history and deletion controls

### Intended design

- Remove routine hard-delete access to `v67_expenses`, `v67_funds` and `v70_donations` for authenticated roles, including Admin, except where a formally approved data-retention/legal process requires an exceptional purge.
- Replace operational delete with archive/deactivate, void or reversal commands. Preserve original amount, receipt/reference, actor, reason, timestamp and linked reversal.
- Fund removal must be blocked while members, payments, donations, claims, expenses, levy rounds or receipts reference the fund. Use inactive status instead.
- Expense/donation corrections must be append-only reversal/adjustment entries rather than rewriting or deleting posted history.
- Admin retains broad administrative capability to inspect, correct via reasoned commands, archive and authorize exceptional processes, but cannot silently erase financial evidence.

### Staging migration outline

- Drop only the verified DELETE policies after confirming policy dependencies and the full set of existing grants.
- Keep RLS enabled and add no permissive replacement DELETE policy.
- Ensure authenticated has no alternative table-level DELETE path; test actual role grants as well as RLS.
- Add archive/reversal commands and audit lineage before enabling any UI controls that depend on them.
- Do not delete existing production or staging rows as part of policy migration.

### Acceptance / rollback

Pass: Admin, Treasurer and all other authenticated roles cannot hard-delete posted financial rows through REST or Edge Function; archive/reversal works and is audited; fund with dependent records cannot be hard-deleted; reports retain original and reversal lineage.

Rollback: hide/disable new archive/reversal UI if defective. Keep hard-delete denied; restore no destructive path merely to recover UI convenience.

## 6. Delivery sequence and gates

| Phase | Deliverable | Required proof | Gate |
|---|---|---|---|
| 0 | Create isolated staging project and synthetic fixtures | Project ref verified separate from Production; no copied member PII | No production writes |
| 1 | Document upload-intent/finalize/download + Storage policy | SEC-15..19 and Storage operation tests pass | Security review |
| 2 | Workflow commands + generic sync denylist + direct Data API restriction | SEC-05..08, SEC-12 and negative REST tests pass | Business owner review |
| 3 | Financial no-delete + archive/reversal | SEC-09..11 plus reconciliation report | Finance owner review |
| 4 | Full role × tambon negative tests | Admin, Executive, Registrar, Treasurer, Collector, Auditor, Member × four tambons | Independent QA |
| 5 | Backup restore and rollback rehearsal | Restored staging project passes smoke/security suite | Release review |
| 6 | Separate production change request | Diff, exact migration, backup proof, maintenance window, rollback, user approval | Explicit approval required |

## 7. Role test matrix

Run every applicable test with synthetic identities for:
- Admin
- Executive
- Registrar in each of the four tambons
- Treasurer in each of the four tambons
- Collector in each of the four tambons
- Auditor
- Member A and Member B in different tambons

Negative tests must include direct Data API, Edge Function and Storage API paths. Admin success-only tests are insufficient. Do not use real member accounts or real ID-card numbers for staging security tests.

## 8. Required artifacts before any staging migration

- Current schema-only backup and a successful restore into a disposable project.
- Full current grants, policies, triggers, constraints, indexes and Edge Function source snapshot.
- Exact migration generated using the supported Supabase CLI workflow; migration filename must be generated by the CLI, not manually invented.
- Edge Function source diff and deployment config diff.
- Automated tests for negative authorization, concurrency, idempotency, audit failure and rollback.
- Storage object inventory reconciliation report (metadata row ↔ bucket/path ↔ parent scope).
- Finance reconciliation report for every archive/reversal behavior.

## 9. Explicit non-actions

No Production migration, SQL write, RLS policy change, Storage bucket change, Edge Function deployment, secret update, Auth setting update, test account creation, data migration, Vercel Preview, Merge or Deploy was performed for this plan.

**Release rule:** Rebuild stays disconnected from live member and financial data until all P0 gates pass in isolated staging and the user separately approves the next environment.
