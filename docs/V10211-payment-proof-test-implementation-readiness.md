# V102.11 — Payment-proof test implementation readiness

Status: repository-source review and test plan only. No migration, Edge Function, Storage policy, bucket setting, secret, Production data, Preview, or deployment is changed.

## 1. Source baseline verified

Reviewed on `main`:

- `supabase/migrations/20261129150434_v67_core_schema_and_rls.sql`
- `supabase/migrations/20261201042513_v70_sync_operations_ledger.sql`
- `supabase/migrations/20261201023945_v70_enforce_claim_create_permission.sql`
- `supabase/functions/v70-sync/index.ts`
- `tests/postgres/v101-bootstrap.sql`
- `.github/workflows/v101-postgres-rls-runtime.yml`
- `tests/v101-migration-replay-safety.test.mjs`
- `docs/v101-role-read-policy-matrix.md`
- `docs/v70-sync-executor-rls-parity-matrix.md`

### Confirmed schema facts

- `public.v67_payments` has UUID primary key, `member_id` (NOT NULL FK), nullable `fund_id`, payment type, amount, payment method/status, paid timestamp, collector, void metadata, and timestamps. There is no proof field or proof relation in the V67 core definition.
- `public.v67_documents` has nullable member/application/claim parent columns and a CHECK requiring exactly one parent. It has no payment parent.
- `public.v67_profiles` is the active-profile source. It stores role, tambon, linked member, permission overrides, and active state.
- `public.v67_funds` stores tambon and `is_central`; the payment scope must be derived from the payment/member/fund relationship, not accepted from upload arguments.
- `public.v70_sync_operations` is a server-only ledger with unique `(user_id, operation_key)`, payload hash and status. `anon` and `authenticated` have no direct table privileges; `service_role` has table privileges.
- Existing helper functions derive role, tambon, member, and permission from `auth.uid()`. Preserve their current security-definer/empty-search-path pattern; do not introduce client-supplied actor IDs.
- Existing V101 PostgreSQL workflow uses a deliberately small Auth compatibility shim and selected migrations against ephemeral PostgreSQL 17. It is not a full Supabase stack and cannot prove Storage RLS, GoTrue, PostgREST, or signed URL behavior.

## 2. Test harness implications

Do not append a payment-proof migration to the current V101 workflow yet. The existing bootstrap creates only `anon`, `authenticated`, `service_role`, a minimal `auth.users`, and `auth.uid()`. A proof lifecycle prototype will also need reviewed synthetic fixtures for profiles, four tambons, central/non-central funds, members, payments, and any Storage simulation. These fixtures must be created inside the disposable database only.

The V101 migration replay safety inventory blocks synthetic import, backup, and destructive-reset migrations. The new tests must not replay those files or query the Production KV table.

## 3. Concrete disposable PostgreSQL test cases

### Schema and privilege catalogue

1. Payment parent FK rejects a proof whose payment does not exist.
2. Unique bucket/path constraint rejects path reuse.
3. Unique payment/version constraint rejects duplicate version numbers.
4. Partial unique index permits no more than one active proof for a payment.
5. Status CHECK rejects unknown lifecycle states.
6. RLS is enabled; no broad direct INSERT/UPDATE/DELETE grants are given to browser roles.
7. `anon`, `PUBLIC`, and `service_role` cannot call client-facing proof RPCs directly unless a narrowly documented server-only boundary explicitly requires it.
8. Security-definer functions have empty search_path, qualified object references, reviewed owner, and exact EXECUTE grants.

### Actor and scope authorization

Build synthetic actors for Admin, Treasurer, Collector, Registrar, Reviewer/Auditor, and linked Member. Test all four tambons plus central and non-central funds.

- Admin can read/manage proof across the four tambons and central funds. Exceptional cross-scope changes require a non-empty reason and immutable audit in the same transaction.
- Treasurer can read/manage only a payment in the effective assigned tambon/fund scope and only with the relevant permission override/default.
- Collector can read only assigned-scope proof when an explicit read capability exists. Upload/replace must deny unless a distinct capability is granted.
- Registrar and Reviewer/Auditor deny by default unless a separate explicit permission is approved and implemented.
- Linked Member denies by default pending a separately approved self-service contract.
- Inactive profile, missing profile, missing payment, unresolved member/fund/tambon, or inactive session must fail closed.
- Forged member, fund, tambon, role, actor, bucket, or path arguments must not change the scope decision.
- Test permission overrides in absent, explicit true, explicit false, and malformed forms.
- Direct metadata table access and direct Storage object access must not bypass the authorized command path.

### Lifecycle, concurrency, and failure handling

1. Reserve creates a pending row only after actor and parent payment authorization.
2. Pending proof cannot be read or receive a usable signed URL.
3. Finalize rejects absent object, mismatched hash, mismatched size, unsupported actual file signature, MIME/extension mismatch, malformed image/PDF, and empty bytes.
4. Successful finalize changes state and appends audit atomically.
5. Same idempotency key + same canonical payload returns the original result; same key + different payload conflicts.
6. Concurrent reserve/replace serializes on the payment row and cannot produce two active versions.
7. Replacement requires the approved permission and reason; the new verified version becomes active while the previous version remains retained/superseded.
8. Audit insertion failure rolls back the metadata transition.
9. Quarantine/restore/reconciliation are privileged, reason-bearing, and auditable. Reconciliation is report-only until separately approved.
10. Void/refund/archived-payment behavior follows the retention decision; do not infer automatic deletion or cascade behavior.

## 4. Integration tests that PostgreSQL alone cannot prove

The disposable PostgreSQL workflow is suitable for table constraints, grants, SQL RPC behavior, transaction rollback, and concurrency prototypes. It is not enough to prove:

- actual Supabase Storage policies and object ownership/path enforcement;
- signed URL authorization and real expiration;
- GoTrue-issued JWT validation and PostgREST role switching;
- Edge Function service-role isolation and actual byte upload/download;
- browser-to-server upload behavior and compatibility with existing legacy proof display.

Those require an approved disposable Supabase environment. Do not create paid staging resources without renewed approval. Do not use Production as a substitute.

## 5. Implementation gate

Before writing a runnable migration or Edge Function, preserve the confirmed versioning and accepted-format decisions, and resolve the four remaining business decisions in V102.10:

1. **Resolved — option A:** at most one current/active proof per payment; replacements create a new version and retain the previous version as superseded history. Tests must reject two active proofs for one payment and verify that replacement never destroys prior versions.
2. **Resolved — option A:** JPEG, PNG, WebP, and PDF only. Reject HEIC/HEIF, GIF, TIFF, and other unsupported formats with a clear Thai-language explanation; do not silently convert. Open: maximum source and stored sizes.
3. Open: Collector upload/replace authority.
4. Open: member self-service proof visibility.
5. Open: retention after void/refund and mandatory replacement reason.

For the remaining open decisions, test expectations must encode only the safe default denials and invariant checks above. Do not silently turn a proposal into a business rule.

## 6. Release boundary

This document is a source-derived test plan, not an executed test report. No tests are claimed as passed by this change. No SQL migration, Edge Function, Storage policy/configuration, Auth setting, secret, Production data, Vercel Preview, or deployment is changed. PR #270 remains open and unmerged. Production rollout remains NO-GO.
