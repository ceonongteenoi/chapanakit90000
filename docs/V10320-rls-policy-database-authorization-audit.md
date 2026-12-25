# V103.20 — RLS Policy and Database Authorization Audit

Status: repository-source audit only. No live Supabase catalog query, migration apply, schema/policy/grant change, Auth/Storage change, business-data read/write, PR, Preview, Merge, or Deploy was performed.

## 1. Audit baseline and limits

- Repository: `ceonongteenoi/chapanakit90000`
- Audited source baseline: `ec0e42fc9a9ee5d370262a652ae5e3d3f69c3096` (main)
- Scope: tracked `supabase/migrations/*.sql`, selected `supabase/source-only-migrations/*.sql`, RLS/authorization tests and prior source/catalog audit notes.
- The repository tree contains both deployable migration files and explicitly named source-only migrations. A file's presence in Git does not prove it was applied to the connected Production project.
- Production catalog facts in older documents are historical snapshots, not current-state proof. The schema inventory says it was captured 2026-12-09; other policy notes refer to later catalog checks, but this audit did not re-query Supabase.

## 2. High-confidence source findings

### 2.1 RLS is enabled broadly, but only `kv` is forced

The core migration enables RLS on the V67 business tables. The legacy `public.kv` migration enables and forces RLS and revokes table access from `anon`/PUBLIC before granting authenticated access. The historical V92 Production inventory reports RLS enabled on all 25 captured public tables and `kv` as the only FORCE-RLS table at that capture.

Implication: ordinary table owners can bypass RLS unless forced; privileged service-role access also bypasses ordinary row policies. Do not treat "RLS enabled" as proof that every server path is policy-constrained. Verify table owner, FORCE state, ACLs and actual caller role for each sensitive path.

### 2.2 Application SELECT is intentionally narrowed

The initial core policy allowed Admin, Executive and Auditor broad application reads, plus permission/tambon-scoped staff. The later source migration `20261217074639_tighten_application_read_to_admin_and_scoped_registrar_20261217.sql` drops and recreates the SELECT policy to allow only:
- Admin; or
- Registrar with effective `applications.read` and matching profile/application tambon.

Executive and Auditor are deliberately excluded from direct application-row SELECT in the later policy. Keep this boundary. A separate summary endpoint must use a minimized DTO and its own server-side authorization; it must not restore broad table access.

### 2.3 Permission helper and profile authority

The core migration defines SECURITY DEFINER helpers in the private schema: `v67_profile_role()`, `v67_profile_tambon()`, `v67_profile_member()`, and `v67_has_permission(text)`. The helpers derive values from the active profile matching `auth.uid()`, and pin `search_path` to empty. Admin defaults to all permission keys; non-Admin overrides take precedence over role defaults, with invalid override values failing closed.

Preserve these properties. Any new SECURITY DEFINER RPC must independently validate actor, active profile, role/capability, exact resource scope and lifecycle constraints. A SECURITY DEFINER function may bypass ordinary RLS depending on its owner; function grants alone do not prove business authorization.

### 2.4 RLS policy composition is permissive by default

PostgreSQL permissive policies combine with OR for a given command. Therefore, a later narrow policy does not narrow access if another applicable permissive policy remains. The application policy migration correctly drops the named earlier SELECT policy before recreating it. Future changes must inventory and remove/replace every overlapping policy for the same table/command, not simply add a narrower policy.

### 2.5 Fund/tambon scoping is uneven across tables

Source migrations add explicit tambon checks to selected writes, notably payments, member-fund links and levy items. However:
- `v67_funds_read` has role/permission paths that do not consistently apply a tambon predicate in the source policy history.
- `v67_expenses_read` in the consolidation migration is role-only for Admin/Executive/Auditor/Treasurer, without an explicit fund/tambon predicate in that policy.
- `v67_levy_rounds_read` is role-only for Admin/Executive/Auditor/Treasurer in the consolidation migration.
- Several oversight roles are intentionally global in older source policies. This needs a business-approved capability/scope matrix and exact fund assignment model before being changed; do not infer that every role should become tambon-only.
- The V103.05 fund assignment model remains a proposal in docs; no `staff_fund_assignments` table/policy was found in the migration tree. Current profile tambon is not an exact fund assignment.

These are source-level scope gaps/decisions, not proof of current Production exposure. Align read and write policies to an approved role × capability × exact-fund × tambon matrix.

### 2.6 Document metadata and Storage are separate boundaries

The normalized `v67_documents` table checks exactly one parent reference. Its read policy and later insert policy have documented role/scope ambiguities; in particular, Treasurer's insert permission branches combine broad permission checks with parent-type branches, and metadata policy does not establish Storage object authorization.

The initial `storage.objects` policies for bucket `docs` are role-only (Admin/Treasurer/Registrar/Auditor for reads; Admin/Treasurer/Registrar for upload/update; Admin for delete). They do not bind an object path to a normalized document row, member, application, claim, exact fund, or tambon. Later repository audits explicitly distinguish Storage RLS from `v67_documents` RLS and warn against assuming one protects the other.

Do not add a broad `storage.objects` join or delete legacy blobs by assumption. Preserve the legacy `docs/b/<hash>` compatibility path while designing object-level authorization and testing real signed URL behavior.

### 2.7 Audit, sync ledger and RPC privileges

- `v67_audit_events` is append-oriented in source: a trigger blocks update/delete; client access is SELECT-only in the core grant set. Confirm every business mutation has appropriate trigger/RPC audit coverage and that no later grants reopen writes.
- `v70_sync_operations` has RLS enabled, table privileges revoked from `anon` and `authenticated`, and `service_role` grants. A later migration adds an explicit deny policy for client roles. This is a server-only ledger, not a browser-readable table.
- The V70 sync implementation's service-role ledger and caller-JWT business write are separate requests/transactions, as documented in V103.19; the ledger does not make the business write atomic.
- V101.65 source migration revokes the legacy six-argument Admin correction RPC from PUBLIC, anon, authenticated and service_role. Keep the superseded endpoint closed; verify the V2 replacement's exact grants and runtime authorization before release.

### 2.8 Dangerous historical reset migration requires deployment-history verification

The tracked migration `20261208030018_backup_and_reset_test_records_20261208.sql` creates backup tables and then deletes rows from `v67_payments`, `v67_levy_rounds`, `v67_claims`, `v67_applications`, and `v67_members` (and nulls expense claim references) inside a transaction.

This is a destructive data migration if executed against populated tables. Its presence in the repository does not establish whether it has already been applied. Before any migration replay, environment rebuild, or Production migration operation, verify the Supabase migration history and the backup tables using an approved read-only Production inspection. Never re-run this file against live data. Do not delete or modify the file in this audit.

### 2.9 Source-only member portal migrations are not deployment proof

The tree separately contains `supabase/source-only-migrations/` for member-portal username/password, atomic lockout and IP rate-limit work. These files are explicitly separated from normal migrations. Do not assume the feature or its database grants/policies are deployed until the staged rollout is approved and verified against the live catalog.

## 3. Risk register

| Area | Source observation | Risk / required next check |
|---|---|---|
| Application PII | Latest source SELECT policy is Admin or scoped Registrar | Verify live policy and all overlapping policies; keep Exec/Auditor off raw rows |
| Fund assignment | No explicit staff-to-fund assignment schema in migration tree | Current tambon profile is insufficient for exact multi-fund access |
| Funds / expenses / levy reads | Some role-based read policies are broad/global | Approve scope matrix; compare actual policy expressions and role grants |
| Documents | Parent metadata checks are not complete semantic type/fund authorization | Decide per-document-type capability and parent mapping |
| Storage | Bucket policies are role-only and separate from metadata RLS | Bind object authorization to parent/scope; test upload, download, signed URLs |
| SECURITY DEFINER | Helpers/RPCs can cross ordinary RLS boundary | Audit owner, EXECUTE grants, pinned search_path, actor derivation and manual predicates |
| Service role | Privileged bypass by design | Keep keys server-only; audit Edge Function endpoints and table access |
| Historical reset | Migration deletes core membership/financial rows | Verify migration history before any replay; never re-run on populated Production |
| Source-only migrations | Member portal files are explicitly segregated | Do not treat as deployed or enable member access without staged validation |

## 4. Required live read-only Supabase catalog verification

Before any policy implementation or rollout, capture and compare:
1. `pg_class.relrowsecurity`, `relforcerowsecurity`, table owner and schema for every current public business table.
2. `pg_policies` complete rows: table, policy name, command, roles, permissive/restrictive mode, `USING`, `WITH CHECK`.
3. `information_schema.role_table_grants` / ACLs for PUBLIC, anon, authenticated, service_role and relevant function EXECUTE privileges.
4. `pg_proc` for SECURITY DEFINER, owner, `proconfig`/search_path, argument signatures and EXECUTE grants.
5. Storage bucket visibility and `storage.objects` policies, without reading object contents or exposing paths/PII.
6. Applied migration history and whether the destructive reset migration is already recorded as applied.
7. Confirm no unknown/manual dashboard policy exists outside tracked migrations.

Use read-only SQL only. Do not inspect member values, secrets, Storage object contents or Auth credentials.

## 5. Safe remediation sequence

1. Obtain a fresh live catalog snapshot and reconcile migration history.
2. Approve role × capability × exact fund × tambon matrix; Admin remains explicit audited superuser.
3. Resolve Treasurer/Executive/Auditor oversight scope for funds, expenses, claims and levy reports.
4. Design document-type-to-parent authorization and Storage object path binding separately.
5. Implement changes only in a disposable Supabase environment with real PostgREST JWT roles, Storage service and negative tests.
6. Test policy OR-composition, cross-fund/tambon denial, role revocation, service-role isolation, SECURITY DEFINER grants, signed URL expiry, and rollback.
7. Only after evidence and explicit approval, prepare a Production migration. No changes are authorized by this audit.

## 6. Validation and non-actions

A companion Node static-contract test checks the source files and the destructive migration warning. It does not execute PostgreSQL, prove deployed policy state, test JWTs/PostgREST/Storage, or certify Production security.

No Supabase query or mutation was made. No migration was applied. No policy, grant, schema, function, trigger, Auth, Storage, secret or business data was changed. No PR was created; therefore no Vercel Preview was triggered. No Merge or Deploy occurred.
