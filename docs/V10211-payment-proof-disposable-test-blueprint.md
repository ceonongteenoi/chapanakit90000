# V102.11 — Disposable payment-proof implementation and verification blueprint

Status: planning/test specification only. This document does not implement a schema, migration, Edge Function, Storage policy, bucket, application change, or Production operation.

## 1. Purpose and non-goals

Turn the V102.10 design contract into an executable, reviewable implementation sequence. The first implementation target must be a disposable Supabase environment with synthetic identities, synthetic payments, synthetic files, and no copied Production data.

Non-goals:
- No Production SQL, RLS, Storage, Auth, secrets, Edge Function, or data changes.
- No Vercel Preview or deployment.
- No reading/exporting legacy KV proof contents.
- No migration or deletion of legacy proof records.
- No paid Supabase branch/staging resource creation without separate approval.

## 2. Environment entry gate

Before any implementation test starts, record:
- disposable project reference and confirmation that it is not the Production project;
- database version and Supabase CLI/MCP version used;
- migration baseline commit and schema snapshot hash;
- synthetic fixture generator version and seed;
- Edge Function configuration with test-only secrets;
- Storage bucket name and policy snapshot;
- test run ID, UTC timestamp, commit SHA, and teardown owner.

Hard fail if the project reference equals the known Production project `yskgbuytmmwhpdgdvgzz`, if a Production credential is loaded, or if a fixture contains copied member/payment/proof data.

Use an isolated project or local Supabase stack. Do not create a paid Supabase branch as a shortcut.

## 3. Proposed implementation slices

### Slice A — schema and catalog
1. Add a dedicated payment-proof relation only after the V102.10 contract is approved.
2. Add FK to the normalized payment primary key, version uniqueness, storage-key uniqueness, constrained lifecycle, and one-active-proof-per-payment invariant.
3. Enable RLS and revoke direct client writes; do not rely on `authenticated` alone.
4. Ensure every privileged database function has a fixed safe search path, schema-qualified objects, explicit execute grants, and a documented caller contract.
5. Add migration rollback notes and catalog assertions.

Acceptance:
- FK rejects unknown payment IDs.
- Concurrent inserts cannot create two active versions for one payment.
- A proof cannot be reassigned to a different payment.
- Direct anon/authenticated table writes fail.
- No unintended PUBLIC execute grant exists.

### Slice B — trusted authorization service
1. Authenticate the caller and resolve the active profile from trusted server-side identity.
2. Resolve payment by opaque payment UUID; derive member, fund, and tambon from trusted database relationships.
3. Resolve explicit capability and effective scope on the server.
4. Reject missing, ambiguous, inactive, or inconsistent relationships.
5. Keep the service-role key server-only; never accept client-supplied scope fields as authority.

Acceptance:
- Changing client-supplied member/fund/tambon/role/path fields cannot change the authorization result.
- Cross-member, cross-fund, and cross-tambon attempts fail closed.
- Admin cross-scope actions require a non-empty reason and an immutable audit event.
- Audit failure prevents the state-changing transaction from committing.

### Slice C — private Storage boundary
1. Use a dedicated private payment-proof namespace; do not broaden the existing `docs` bucket policy as a shortcut.
2. Generate opaque object keys on the server.
3. Validate actual bytes, signature, size, and MIME on the server; browser metadata is advisory only.
4. Permit reads only after exact proof-row authorization.
5. Issue short-lived signed URLs only after authorization; never expose a permanent public URL.

Acceptance:
- Direct object access without a signed URL is denied.
- A signed URL expires within the configured short lifetime.
- Wrong MIME/signature, oversized, empty, malformed, and hash-mismatched files are rejected.
- Object path guessing or path substitution cannot access another payment's proof.

### Slice D — lifecycle, audit, and reconciliation
1. Reserve pending upload using actor-bound idempotency.
2. Finalize only after verifying stored object bytes and metadata.
3. Replace by creating a new version; retain the previous version as superseded.
4. Quarantine/restore and reconcile only through reason-bearing privileged commands.
5. Make orphan/missing-object reconciliation report-only initially.

Acceptance:
- Pending or quarantined proofs cannot be read.
- Failed finalization leaves no readable active proof.
- Concurrent replacement serializes deterministically.
- Replaying the same idempotency key and payload returns the same logical result.
- Reusing the key with a different payload returns a conflict.
- Missing-object and orphan-object reports do not silently delete or mutate data.

## 4. Minimum synthetic test identities

Create only synthetic fixtures:
- Admin with cross-scope capability.
- Treasurer assigned to one synthetic tambon and one synthetic fund.
- Collector assigned to a separate synthetic scope.
- Registrar and Reviewer without proof capability.
- Member identity with no member self-service proof capability.
- Inactive staff profile.
- Authenticated user with no active application profile.
- Anonymous caller.

Create synthetic payments across at least two tambons and two funds, including active, voided, refunded, and archived lifecycle states. Use generated files only.

## 5. Required automated test suites

| Suite | Required cases | Pass condition |
|---|---|---|
| Schema | FK, uniqueness, lifecycle checks, active-version invariant, RLS/catalog grants | All invalid states rejected |
| Identity | anonymous, inactive, missing profile, expired/invalid JWT | Denied without data leakage |
| Scope | same scope, cross tambon, cross fund, central fund | Exact allow/deny matrix |
| Capability | explicit read, upload, replace, quarantine capabilities | No capability inheritance by implication |
| IDOR/BOLA | forged payment/member/fund/tambon/path IDs | No cross-record access |
| Storage | direct URL, signed URL expiry, guessed key, path substitution | Only authorized short-lived read succeeds |
| File validation | spoofed MIME, bad signature, oversize, empty, malformed, hash mismatch | All invalid fixtures rejected |
| Concurrency | simultaneous reserve/finalize/replace and duplicate requests | One valid active version; deterministic replay/conflict |
| Audit | missing reason, audit insert failure, cross-scope Admin | State change and audit remain atomic |
| Lifecycle | pending, active, superseded, quarantined, void/refund, archived | State-specific policy enforced |
| Reconciliation | missing object, orphan object, duplicate object mapping | Report-only; no silent deletion |
| Regression | existing payment create/read/receipt and fund mapping | No unrelated payment/fund regression |

Run both database-level tests and real Supabase integration tests. PostgreSQL-only tests cannot prove Storage RLS, signed URL, GoTrue/JWT, or Edge Function behavior.

## 6. Evidence required per test run

Publish a sanitized report containing:
- commit SHA and environment identifier (not secrets);
- migration/catalog assertion results;
- test suite counts and pass/fail summary;
- negative authorization test results;
- Storage direct-access and signed-URL expiry results;
- concurrency/idempotency results;
- audit atomicity results;
- regression results;
- cleanup verification.

Never include actual member names, ID-card numbers, payment amounts, proof images, object paths, JWTs, signed URLs, service-role keys, or raw personal data in CI logs or artifacts.

## 7. Rollback and cleanup

- Apply migrations only to disposable test database.
- Keep rollback SQL and forward-fix notes in the same reviewed change.
- Remove synthetic objects and fixtures after the run.
- Verify no test users, files, buckets, secrets, or rows remain.
- Preserve test logs only after sanitization.
- Do not run teardown commands against any project whose environment identity is uncertain.

## 8. Release gates

Gate 0 — V102.10 business contract reviewed; open business decisions resolved or explicitly left deny-by-default.

Gate 1 — disposable environment verified; synthetic-only fixture proof recorded.

Gate 2 — schema/catalog and authorization suites pass.

Gate 3 — Storage and Edge Function integration suites pass, including direct-access denial and signed URL expiry.

Gate 4 — concurrency, idempotency, audit, lifecycle, and regression suites pass.

Gate 5 — independent review of migration, RLS, Storage policies, Edge Function code, secrets handling, and rollback.

Only after Gates 0–5 may a separate Production change proposal be prepared. Each Production migration, Storage change, Edge Function deployment, legacy migration, and website deployment requires its own explicit approval. This blueprint grants none of those approvals.

## 9. Current NO-GO items

- The normalized live payment/proof mapping is not established.
- The five V102.10 business decisions remain open.
- No disposable Supabase environment has been verified for this work.
- No end-to-end Storage/JWT/Edge Function proof-of-authorization test has been run.

Therefore this document is a test blueprint, not evidence that the feature is implemented or safe for Production.
