# V102.10 — Payment-proof normalized design and authorization contract

Status: design contract only. No SQL migration, Edge Function, application code, Storage policy, bucket setting, secret, or Production data is changed.

## 1. Decision

Prefer a dedicated `public.v67_payment_proofs` relation over overloading `public.v67_documents`.

Reason: the current document relation has mutually exclusive `member_id`, `application_id`, and `claim_id` parents and no `payment_id`. Payment proof is evidence of a specific financial transaction, with different lifecycle, access, retention, replacement, void/refund, and audit requirements. Reclassifying proof as a member or claim document would weaken parent integrity and create cross-transaction authorization ambiguity.

**Business decision confirmed by the user:** option A — each payment has at most one current/active proof file. Replacements create a new version; previous versions remain retained as superseded history. Multiple simultaneous active proofs for one payment are not supported. This confirms the lifecycle choice only; it does not approve schema creation, runtime implementation, or Production changes.

## 2. Proposed logical model

One payment can have multiple proof versions over time, but at most one current/active proof version. Preserve prior versions as superseded/retained records; do not overwrite history.

Suggested fields (names are provisional):
- `id uuid primary key`
- `payment_id uuid not null references public.v67_payments(id)`
- `version_no integer not null`
- `storage_bucket text not null default 'payment-proofs'` (new private bucket is a candidate; do not create it yet)
- `storage_path text not null` (server-generated opaque key, never client-selected)
- `mime_type text not null`
- `byte_size bigint not null`
- `sha256 text not null`
- `status text not null` with a constrained lifecycle such as pending, active, superseded, quarantined, deleted
- `uploaded_by uuid not null`
- `created_at timestamptz not null`
- `supersedes_id uuid null references public.v67_payment_proofs(id)`
- `reason text null` for replacement/correction
- `idempotency_key text not null` scoped to actor/command
- audit linkage or immutable audit event in the existing audit chain

Required constraints:
- Unique (`payment_id, version_no`).
- Unique (`storage_bucket, storage_path`).
- At most one active proof per payment (partial unique index).
- Foreign key prevents proof without a payment.
- No client-provided object path, member ID, fund ID, tambon ID, or role is authoritative.
- Derive member/fund/tambon scope from the trusted payment row and its trusted relationships.

A separate bucket is a candidate for isolation, not a mandatory decision. Do not create it or change the existing `docs` bucket as part of this design.

## 3. Authorization contract

Every command resolves the payment row server-side and derives scope from that row. Reject if payment is missing, archived under a prohibited state, or scope cannot be resolved.

- **Admin:** may read and manage proof across all four tambons and central funds; every exceptional cross-scope action requires a reason and immutable audit event.
- **Treasurer:** may read/manage proof only for payments in the Treasurer's effective tambon/fund scope and only with the relevant explicit capability.
- **Collector:** may read proof only for payments in the Collector's assigned scope and only with an explicit read capability. Upload/replace requires a separately granted capability; do not infer it from collection access.
- **Registrar/Reviewer:** no proof access unless a future explicit capability and business need are approved.
- **Member self-service:** disabled by default in this contract until identity verification, member-payment linkage, and self-access policy are explicitly designed and approved.
- **Anon/service_role:** no direct client access. Service role is confined to trusted server implementation and must not be exposed to browsers.

Frontend capability checks are UX only. The server must enforce authorization on every read, upload, replacement, and archive command. Storage object access must be mediated by a trusted server endpoint that authorizes the exact proof row before issuing a short-lived signed URL.

## 4. Command and transaction boundaries

Proposed commands:
1. `payment_proof_upload_reserve`: authenticate actor, resolve payment, authorize exact scope, validate declared metadata and idempotency key, reserve pending proof.
2. `payment_proof_finalize`: server verifies actual object existence, byte size, MIME, and SHA-256; atomically activates metadata and writes audit. A pending upload without a verified object must never be readable.
3. `payment_proof_read_url`: authorize exact payment/proof, verify active status, create a short-lived signed URL, and audit access where policy requires.
4. `payment_proof_replace`: require explicit replace capability and reason; new version becomes active only after successful verification; prior active version becomes superseded in the same transaction.
5. `payment_proof_quarantine` / `payment_proof_restore`: privileged, reason-bearing, audited lifecycle commands.
6. `payment_proof_reconcile`: Admin-only controlled reconciliation of missing/orphan object metadata; no silent deletion.

All state-changing commands must use actor-bound idempotency, canonical payload hashes, row locks, atomic metadata/audit writes, and stable error codes. Upload bytes may be stored before finalization; failed finalization must leave an inaccessible pending object for a bounded cleanup/reconciliation process, not a readable proof.

## 5. File validation contract

Do not infer actual Production file types from HTML picker declarations. Validate both original file and final stored bytes.

Candidate policy to be tested with synthetic fixtures before approval:
- Raster images: JPEG, PNG, WebP.
- PDF: application/pdf.
- Reject empty files, unknown MIME, MIME/extension mismatch, malformed image/PDF, and payloads above the configured per-flow cap.
- Detect actual file signature server-side; do not trust browser `File.type` or extension alone.
- Re-encode supported images to a safe canonical format where feasible, then compute size/hash from final bytes.
- Keep the existing payment-proof PDF 900 KB client behavior as a compatibility reference only; server cap remains undecided pending business confirmation and device testing.
- Do not apply a bucket-wide allowlist or size cap to the existing `docs` bucket based on this proposal.

## 6. Legacy compatibility and migration

- Preserve legacy `p.proof` reads while the normalized path is being designed and tested.
- Do not bulk-read or export proof contents for audit.
- Do not migrate a legacy proof until its stable payment UUID and payment/fund relationship can be verified.
- Reconcile presence, type, size, and cryptographic hash without including proof contents or personal data in reports.
- A normalized proof must be successfully downloaded under intended roles before legacy evidence is marked migrated.
- Do not delete or overwrite legacy KV/blob records during initial migration.
- Keep legacy and normalized object namespaces separate until a record-level mapping and rollback are proven.

## 7. Required test matrix

### Schema/catalog
- Payment FK, uniqueness, active-version partial unique index, storage path uniqueness, status check, RLS enabled, no broad client table writes.
- SECURITY DEFINER functions use empty search_path, schema-qualified objects, trusted owner, and explicit EXECUTE grants.
- No anonymous, PUBLIC, or service_role direct execution unless strictly required by a documented server-only contract.

### Authorization
- Admin read/write across all four tambons and central funds, with reason/audit on exceptional actions.
- Treasurer same-scope allow; cross-tambon, cross-fund, and central-fund deny unless explicitly assigned.
- Collector same-assigned-scope read allow; upload/replace deny without explicit capability.
- Registrar/Reviewer deny by default.
- Member self-service deny by default.
- Forged client member/fund/tambon/path values have no effect.
- Direct Storage object URL and direct table access cannot bypass the trusted endpoint.

### Lifecycle and resilience
- Upload reserve → verified finalize → read URL.
- Missing object, wrong hash, wrong size, MIME spoof, malformed file, expired URL, and denied role fail closed.
- Replacement creates a new version and retains prior history.
- Concurrent attach/replace serializes; same idempotency key + same payload replays the original result; changed payload conflicts.
- Audit failure rolls back metadata state transition.
- Void/refund/archived payment behavior follows an explicitly documented retention policy.
- Orphan and missing-object reconciliation is report-only until separately approved.

### Integration boundary
- Run against disposable PostgreSQL/Supabase with synthetic users, payments, funds, and files.
- PostgreSQL-only tests are not sufficient to prove Storage RLS, signed URL behavior, or GoTrue/JWT integration.
- Do not create paid staging resources without renewed approval.

## 8. Open decisions before implementation

1. **Resolved — one current proof with retained versions.** Option A confirmed by the user. Enforce at most one active proof per payment; each successful replacement creates a new version and preserves the previous version as superseded history.
2. Open: accepted file formats and maximum source/stored sizes for each payment-proof path.
3. Open: whether Collectors may upload/replace proof or only view it.
4. Open: whether members will ever be allowed to view their own payment proofs.
5. Open: retention after payment void/refund and whether proof replacement always requires a reason.

The versioning cardinality decision is now confirmed. The remaining four decisions must be resolved before implementation can encode their business behavior.

## 9. Release gate

NO-GO for Production. This contract must receive review, then be implemented in a separate feature branch with disposable-environment schema, RLS, Storage, Edge Function, concurrency, and rollback tests. Production SQL, Storage policy, bucket configuration, Edge Function deployment, legacy migration, and Vercel deployment each require separate explicit approval.
