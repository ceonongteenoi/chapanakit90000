# V102.20 — Payment Proof API server boundary and threat model

Status: implementation-ready API contract proposal only. No Edge Function, SQL migration, Storage bucket/policy, Auth setting, secret, Production data, Preview, or deployment was changed.

## 1. Purpose

Define a single trusted server boundary for payment-proof operations. Browser code may request an operation and display a result, but it must never decide the actor's role, payment scope, storage bucket, object path, proof status, or whether an object may be read.

This contract builds on V102.10–V102.19. It incorporates the user-confirmed option A versioning rule from V102.10: at most one active proof per payment, with retained superseded versions. Four other business decisions remain open. This does not authorize runtime implementation or Production changes.

## 2. Proposed Edge Function boundary

Candidate function name: `v67-payment-proof`.

Accept POST requests only, with a small JSON control envelope. Binary upload transport is a separate implementation choice and must not be mixed with arbitrary client-selected Storage paths.

Required common request properties:
- `command`: one of the enumerated commands below.
- `payment_id`: canonical V67 UUID. It identifies the target payment only; it does not grant access.
- `operation_key`: actor-scoped idempotency key with a strict length/character limit.
- `request_id`: optional correlation value, normalized and length-limited by the server.
- Command-specific values such as `proof_id`, `reason`, or declared file metadata.

Never accept as authority:
- `actor_id`, `app_role`, `is_admin`, `tambon_id`, `fund_id`, `member_id`, or permission booleans from the browser;
- bucket name, object path, storage owner, version number, proof status, or audit actor;
- a receipt number as the unique payment identity;
- a JWT decoded by browser code or a front-end capability check.

## 3. Authentication and current-profile resolution

For every command:

1. Require a Bearer token and reject missing or malformed credentials.
2. Validate the token with Supabase Auth `getUser(token)`; do not trust unverified JWT decoding.
3. Derive actor UUID only from the verified Auth user.
4. Query `v67_profiles` server-side by that UUID and require exactly one active profile.
5. Read the current database `app_role`, `permission_overrides`, `tambon_id`, and any approved fund-assignment source. Do not authorize from JWT `app_metadata.app_role`.
6. Resolve the canonical payment row by `payment_id`; derive its member, fund, tambon, and central-fund status from trusted database relationships.
7. Apply the proof-specific capability and scope decision for the requested command.
8. Recheck the current profile and payment/proof association before every later stage, including finalize, replacement, restore, and signed read URL issuance.

Missing/inactive profile, missing payment, inconsistent or unresolved member/fund/tambon relationship, unsupported permission value, or unavailable authorization dependency must fail closed.

A request that passes authentication but fails scope must not reveal whether another tambon's payment or proof exists. Return a stable generic authorization/not-found response.

## 4. Command contract

| Command | Purpose | Required server checks |
|---|---|---|
| `reserve_upload` | Reserve a pending proof version | Current profile; create/replace capability; payment scope; idempotency; allowed declared metadata; payment row lock |
| `finalize_upload` | Verify uploaded bytes and activate proof | Re-authenticate; recheck profile/scope; exact pending proof/payment binding; actual object existence, signature, MIME, size and SHA-256 |
| `read_url` | Issue short-lived download URL | Re-authenticate; recheck current read capability/scope; proof belongs to exact payment; active state; server-selected bucket/path |
| `replace` | Start a new version and supersede old version after successful finalize | Replace capability; reason where policy requires; lock payment; preserve old version; no gap that exposes pending version |
| `quarantine` | Restrict a suspicious or invalid proof | Privileged capability; mandatory reason; audit |
| `restore` | Restore a quarantined proof | Privileged capability; verify bytes and parent binding again; mandatory reason; audit |
| `reconcile` | Report missing/orphan metadata or objects | Admin-only; read-only report by default; no automatic deletion |

The browser must not call Storage object APIs directly for normalized payment proofs. It receives only a server-authorized, short-lived URL or upload capability bound to a server-generated opaque object key, if the selected transport uses signed URLs.

## 5. Storage and byte-integrity boundary

- Use a dedicated private proof bucket as a candidate isolation boundary; do not change the existing `docs` bucket or its policies in this phase.
- Generate an unpredictable object key on the server after authorization. Do not derive it from member name, citizen ID, receipt number, or other personal data.
- Bind the pending proof row to the exact payment UUID, generated bucket/path, actor, idempotency key, and expected upload metadata.
- Validate actual uploaded bytes server-side: non-empty, supported signature, MIME consistency, size limit, and SHA-256. Browser MIME and extension are hints only.
- Finalize only after verifying the exact reserved object. A pending or quarantined proof must never receive a read URL.
- Signed URL issuance must be after a fresh authorization check and use the stored server-side bucket/path. Never sign a path supplied by the browser.
- Avoid returning service-role credentials, raw storage paths, or permanent public URLs.
- Failed or abandoned uploads remain inaccessible and are handled by a bounded, report-first reconciliation process. Do not silently delete legacy or unmatched objects.

Upload transport (server-streamed bytes versus a narrowly scoped signed upload URL) remains an engineering decision to validate against the deployed Supabase version and supported file sizes. Do not assume a URL's expiry or one-time-use semantics without verifying them in a disposable environment.

## 6. Authorization matrix baseline

These are safe defaults carried forward from V102.10/V102.17/V102.18, not newly approved business permissions:

- **Admin:** cross-tambon and central-fund management; require a reason and immutable audit for exceptional cross-scope operations.
- **Treasurer:** allow only after a verified effective fund/tambon assignment model and explicit proof capability exist. Current source only proves tambon-scoped payment update behavior; it does not prove per-user fund assignments.
- **Collector:** scoped read only if an explicit proof-read capability is granted. Upload/replace denied until separately approved.
- **Executive/Auditor:** proof access is separate from broad payment-row access. Deny by default until proof-specific scope is decided.
- **Registrar:** deny by default.
- **Member:** self-service proof access disabled pending a separate identity and ownership contract.
- **Reviewer:** not a current V67 app_role enum value; do not create a role implicitly.
- **service_role:** server-only, never a browser identity or authorization substitute.

Admin remains the sole broad cross-scope authority as previously specified. This design does not introduce a second-approver requirement.

## 7. Transaction, idempotency and audit invariants

- Use canonical payload hashing and actor-bound idempotency. Same actor/key/same payload replays the same result; same actor/key/different payload conflicts.
- Lock the payment row for version allocation and active-proof transitions. Concurrent replacements must not create two active versions.
- A pending upload cannot be read. Failed finalize cannot activate a proof.
- Proof metadata, lifecycle transition, and audit event must commit atomically. If audit fails, the state transition fails.
- Keep old proof versions and source mapping for traceability; no cascade deletion from payment or member.
- Use append-only audit events with actor UUID, current database role, payment UUID, proof UUID, command, scope, reason, request ID, timestamp, and outcome. Never log file bytes, signed URLs, tokens, or personal data unnecessarily.
- Treat object-store writes and PostgreSQL writes as a recoverable two-phase workflow: reserve → upload → verify/finalize. Reconciliation reports partial failures; no automatic destructive cleanup in initial rollout.

## 8. Threat model and mandatory tests

| Threat | Required control/test |
|---|---|
| Stale or forged JWT role | Auth getUser + current database profile; mismatch test |
| Inactive or downgraded actor | Recheck profile on each command; deny after deactivation/downgrade |
| Cross-payment ID substitution | Proof row must match the requested canonical payment; mismatch denied |
| Cross-tambon/fund access | Derive scope from payment relationships; deny unresolved/cross-scope |
| Client path/bucket injection | Ignore/reject client path and bucket; server-generated key only |
| Direct Storage bypass | No browser access to normalized proof bucket; test direct authenticated and anon requests |
| MIME/extension spoofing | Inspect actual bytes and hash; reject mismatch |
| Pending-object disclosure | No read URL before verified finalize |
| Replay or altered retry | Actor-bound idempotency + payload hash |
| Concurrent replacement | Payment row lock + one-active-version constraint |
| Signed URL issued before permission revocation | Fresh profile/scope check at URL issuance; test expiry and revocation boundary |
| Audit omission | Atomic audit; injected audit failure rolls back metadata |
| Legacy proof confusion | Keep legacy KV namespace separate until exact verified crosswalk exists |

Tests must cover Admin, Treasurer, Collector, Executive, Auditor, Registrar, Member, inactive profile, missing profile, and four tambons plus central/non-central funds. Use synthetic identities and files only.

## 9. Business decisions and implementation gates

**Resolved — versioning cardinality:** the user selected option A. A payment has at most one current/active proof. Replacing it creates a new version; only after the new bytes are verified does the new version become active and the prior version become superseded. Prior versions remain retained and auditable; no simultaneous active proofs and no destructive overwrite.

**Resolved — accepted formats:** the user selected option A: JPEG, PNG, WebP, and PDF only. The normalized flow must inspect actual bytes/signatures and verify MIME consistency; browser MIME and extension are hints only. Reject HEIC/HEIF, GIF, TIFF, and other unsupported formats with a clear Thai-language explanation. Do not silently convert unsupported formats. This policy does not alter legacy proof objects.

**Still open:**
1. Maximum image source bytes, PDF source bytes, and final stored-object bytes. Do not infer these from legacy client-side thresholds.
2. Whether Collector may upload/replace.
3. Whether members may view their own proofs.
4. Retention after void/refund and whether every replacement requires a reason.

Do not implement a runnable migration or Edge Function until the four open decisions are confirmed and the fund-assignment source for Treasurer scope is verified.

## 10. Verification and release gate

Source-contract tests can verify this API contract and existing source boundaries. PostgreSQL disposable tests can verify constraints, grants, row locks, and transaction behavior. Actual Auth/JWT, Storage policies, signed upload/download URL behavior, Edge Function runtime, and file-byte handling require an approved disposable Supabase environment.

No paid staging resources should be created without renewed approval. No Production SQL, RLS, Storage, Edge Function, Auth metadata, secrets, legacy migration, Preview, or deployment is authorized by this document.

**Release decision: NO-GO for Production.** PR review and disposable-environment integration tests are required before implementation approval.
