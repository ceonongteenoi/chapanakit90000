# V71 Production Policy Manifest — First Parity Run

**Captured:** 2026-12-04  
**Production source:** Supabase project `yskgbuytmmwhpdgdvgzz`, read-only catalog queries  
**Test target:** Neon disposable branch `v71-auth-rls-harness` (`br-snowy-grass-bibx6rc3`)  
**Decision:** FAIL — Neon branch is not a Production-parity staging database.

## Supabase Production baseline

- 25 public ordinary tables (`pg_class.relkind = 'r'`).
- All 25 have RLS enabled.
- Only `kv` has FORCE ROW LEVEL SECURITY enabled.
- Policy counts and canonical SHA-256 digests are recorded in `supabase/tests/v71_production_policy_parity_manifest.sql`.
- The manifest test compares the table inventory, RLS flags, FORCE RLS flags, policy counts, and canonical policy expression digests.

## Neon harness result

The manifest test was executed against the disposable Neon harness and correctly failed closed:

`V71 RLS parity failed: expected 25 public tables, found 34`

A read-only catalog inventory found:

| Finding | Supabase Production | Neon harness |
|---|---:|---:|
| Public ordinary tables | 25 | 34 |
| Tables with RLS enabled | 25 | 26 |
| Tables without RLS | 0 | 8 |
| Tables with FORCE RLS | 1 | 0 |

The harness has extra development/accounting objects that are not part of the 25-table Production inventory: `schema_migrations`, `v70_audit_events`, `v70_dev_access`, `v70_dev_user_fund_scopes`, `v70_dev_user_tambon_scopes`, `v70_journal_entries`, `v70_journal_lines`, `v70_period_closes`, `v70_receipt_batches`, and `v70_receipt_items`.

The harness is missing the Production `kv` table. It also has incomplete policy/RLS coverage on existing Production tables:

- `v67_app_settings`: 0 policies, RLS disabled (Production: 3 policies).
- `v67_documents`: 2 policies (Production: 3).
- `v67_expenses`: 3 policies (Production: 4).
- `v67_funds`: 3 policies (Production: 4).
- `v67_levy_items` and `v67_levy_rounds`: RLS disabled, 0 policies (Production: 4 each).
- `v67_member_beneficiaries` and `v67_member_funds`: 3 policies each (Production: 4 each).
- `v67_member_portal_credentials`, `v67_member_portal_events`, and `v67_member_portal_sessions`: RLS disabled, 0 policies.
- `v67_members`: 3 policies (Production: 4).
- `v67_notification_outbox`: RLS disabled, 0 policies (Production: 2).
- `v67_profiles`: 3 policies (Production: 4).
- `v67_tambons`: 2 policies (Production: 4).
- `v70_donations`: 3 policies (Production: 4).

The exact expected policy definitions are protected by the manifest's SHA-256 comparisons, so a matching policy count alone cannot pass the test. The policy manifest was executed against the Neon harness and failed at the inventory gate (34 tables instead of 25), as intended. The ACL manifest was also executed and failed: most shared business tables expose only three matching role grants in the harness versus 11 in Production; audit and tambon grants also differ; several Production tables have no matching harness grants. A companion `supabase/tests/v71_production_acl_parity_manifest.sql` records the exact current table grants for anon/authenticated/service_role and checks their SHA-256 digests. This deliberately captures current Production state; it does not approve the broad authenticated DML grants on `v67_audit_events`, which remain a separately reviewed hardening candidate.

## Required next work

1. Build a fresh, disposable staging branch from a schema source that includes the exact 25 Production tables. Do not promote or reuse the development-only objects as if they were Production schema.
2. Reconstruct the `private` authorization helpers and grants from the read-only Production catalog snapshot, retaining the non-exposed `private` schema.
3. Apply the Production policy set to staging only, then run the manifest test.
4. Add real role/tambon test fixtures for admin, executive, treasurer, registrar, collector, auditor, and member across all four tambons, including inactive profiles and permission overrides.
5. Add ACL parity assertions separately from RLS policy assertions, especially the deny-only sync ledger and audit table's current grants.
6. Only after catalog parity passes, run behavioral tests for cross-tambon reads/writes, central-fund boundaries, member self-access, approval assignment, documents, notifications, and member-portal isolation.

## Safety status

- This run was read-only on both Supabase Production and the Neon harness.
- No Production schema, data, Auth settings, or Edge Functions were changed.
- No Neon business rows were written.
- PR #5 remains Draft; do not merge or deploy based on this result.
