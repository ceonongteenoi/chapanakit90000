# Supabase Migration History Parity — 2026-12-17

สถานะ: read-only migration metadata inventory
Repository: `ceonongteenoi/chapanakit90000`
Base commit: `44697611e2164699af21d394fdb6c4eebba8f966`
Supabase project ref: `yskgbuytmmwhpdgdvgzz`

## Executive finding

The Supabase Preview check on the current main commit failed with:

```
Remote migration versions not found in local migrations directory.
```

A read-only comparison found:

- Remote Supabase migration history: **45 versions**
- SQL migration files in `main/supabase/migrations`: **3 files**
- Remote versions absent from the local directory: **45**
- Local files whose versions are not present in the remote history: **3**

This is migration-history drift in both directions. It is not evidence that the database schema is missing those changes; the remote migration history records that those versions were applied. It does mean the repository does not contain the corresponding SQL files needed for a reproducible local/CI migration history.

## Remote versions absent from the local directory

| Version | Remote migration name |
|---|---|
| 20261128042701 | shared_auth_role_based_kv |
| 20261128042752 | revoke_public_rls_trigger_exec |
| 20261128092144 | enforce_active_staff_roles |
| 20261128092310 | move_staff_role_lookup_to_private_schema |
| 20261129150434 | v67_core_schema_and_rls |
| 20261129150514 | v67_seed_funds_profiles_and_indexes |
| 20261129150551 | v67_security_scope_audit_and_auth_triggers |
| 20261129152135 | v67_import_synthetic_members_and_payments |
| 20261129152303 | v67_import_synthetic_applications_and_claims |
| 20261129152333 | v67_import_synthetic_expenses_and_levy_rounds |
| 20261129152439 | v67_rls_policy_consolidation_and_fk_indexes |
| 20261129155700 | v67_member_relations_and_legacy_meta |
| 20261129155733 | v67_legacy_compatibility_fields |
| 20261129155754 | v67_member_funds_policy_tuning |
| 20261130001940 | member_portal_credentials |
| 20261130002228 | member_portal_audit_events |
| 20261130002312 | member_portal_explicit_deny_policies |
| 20261130044643 | v69_member_portal_sessions |
| 20261201010610 | v70_scope_claim_beneficiary_reads |
| 20261201011349 | v70_scope_expenses_and_levy_by_tambon |
| 20261201011426 | v70_scope_payments_claims_member_funds_and_levy_items |
| 20261201011432 | v70_fix_member_funds_insert_scope |
| 20261201011505 | v70_scope_funds_by_tambon |
| 20261201014533 | v70_scope_member_funds_reads_by_tambon |
| 20261201020427 | v70_member_beneficiary_permission_scope |
| 20261201023034 | v70_scope_member_requests_and_document_uploads |
| 20261201023114 | v70_lock_legacy_kv_to_active_admin |
| 20261201023222 | v70_enforce_fund_and_levy_write_permissions |
| 20261201023303 | v70_align_member_and_levy_reads_with_permission_overrides |
| 20261201023945 | v70_enforce_claim_create_permission |
| 20261201024749 | v70_validate_payment_fund_tambon_scope |
| 20261201024835 | v70_prepare_donations_and_adapter_schema |
| 20261201042513 | v70_sync_operations_ledger |
| 20261201042728 | v70_beneficiary_legacy_idempotency_index |
| 20261201045613 | v70_sync_client_deny_and_donation_fund_index |
| 20261201045648 | v70_member_portal_fk_indexes |
| 20261203003906 | fix_v67_new_user_null_app_role |
| 20261208030018 | backup_and_reset_test_records_20261208 |
| 20261214074022 | v10049_allow_application_sync_entity |
| 20261216031204 | v10115_approval_guard_admin_takeover_audit_v2 |
| 20261216032056 | v10116_lock_audit_client_insert |
| 20261216032214 | v10117_restrict_audit_trigger_function_execution |
| 20261217074016 | backup_legacy_kv_before_migration_20261217 |
| 20261217074621 | restrict_application_reads_remove_exec_auditor_broad_access_20261217 |
| 20261217074639 | tighten_application_read_to_admin_and_scoped_registrar_20261217 |

## Local migration files absent from remote history

| Local file | Version |
|---|---|
| 20261217084500_member_portal_username_password.sql | 20261217084500 |
| 20261217100000_member_portal_atomic_lockout.sql | 20261217100000 |
| 20261217120000_member_portal_ip_rate_limit.sql | 20261217120000 |


## Repository history cross-check

The GitHub commit history query for `supabase/migrations` returned only these four commits:

| Commit | Message |
|---|---|
| `7ae223e1f8c76ca40951685acc527e7e0ca3fe7f` | Add atomic member portal IP rate limit RPC |
| `b1f4e012e8f904bf44ac8c878cf3ce3c652920ff` | Add atomic member portal lockout RPCs |
| `e078c118b65674fc71b7e6ad8080f15f38f82a5b` | Tighten member credential migration integrity check |
| `4ecb8cb4ed0a8aa89fc139c26ced6fadb65fbcf2` | Add member username and password schema migration |

No original SQL files for the 45 remote-applied versions were found in the tracked `supabase/migrations` path history. Therefore, do not assume they can be recovered from the current Git history. Check verified release archives, database backups, or the original migration authoring workspace before attempting reconstruction.

## Why this must not be auto-repaired

- Do not run `supabase db push`, `migration repair`, `db reset`, or apply any migration to Production as a quick fix.
- Do not mark remote versions reverted or applied merely to silence the check.
- Do not replay historical migrations. In particular, a migration name indicating backup/reset of test records must be reviewed from its original SQL before any use; it is already recorded in remote history.
- The three local-only migrations may represent unapplied work. Their SQL must be reviewed against the live schema and intended release sequence before any application.
- Reconstructing missing historical files from the current schema is not equivalent to recovering the original migration SQL and can create false reproducibility.

## Safe reconciliation plan

1. Recover the exact original SQL for every remote-applied migration from trusted Git history, archived deployment artifacts, or a verified source-of-truth backup. Preserve original version prefixes and contents; do not synthesize historical SQL from current schema.
2. Review each recovered file for destructive operations, seed/test data, secrets, role grants, RLS, and function ownership.
3. Independently review the three local-only migrations and establish whether each is intended to be applied, superseded, or held.
4. Build a disposable Supabase staging project/database and verify that the recovered ordered migration set reproduces the expected schema and security posture.
5. Compare schema, RLS policies, grants, functions, triggers, and indexes with Production using read-only inspection.
6. Only after parity and rollback evidence are complete, propose a separately approved migration-history reconciliation plan. No Production action is implied by this inventory.

## Scope and actions

- Supabase project status was read as `ACTIVE_HEALTHY`.
- Only migration history metadata was read; no member, application, payment, receipt, or audit-event rows were queried.
- No SQL was executed.
- No schema, RLS, Auth, Edge Function, secret, or Production data was changed.
- No migration was applied, repaired, reset, or pushed.
- This branch is documentation-only. No PR was opened; no Preview, Merge, or Deploy was initiated by this work.
