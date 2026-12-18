# Direct-table DELETE policy audit

**Reviewed:** 2026-12-18  
**Scope:** read-only Production policy catalog inspection and repository migration-source review  
**Status:** known financial/member-history integrity risk; no Production change authorized or performed.

## Executive finding

The current repository Sync source disables permanent deletion for every entity in its allowlist. That protection does **not** remove direct-table DELETE permissions granted by PostgreSQL RLS policies.

A read-only query of Production `pg_policies` on 2026-12-18 confirmed the following policies:

| Table | Production DELETE policy | Effective scope observed |
|---|---|---|
| `v67_member_funds` | `v67_member_funds_delete` | Admin; or Treasurer with effective `funds.update`, same-tambon member and same-tambon non-central fund |
| `v67_member_beneficiaries` | `v67_member_beneficiaries_delete` | Admin |
| `v70_donations` | `v70_donations_delete` | Admin |

The repository migrations contain the corresponding policy definitions. These are not hypothetical policy proposals.

## Why this matters

- A caller who can reach the Supabase Data API directly may attempt a DELETE without using `v70-sync`.
- The Sync function's `deleteAllowed: false` guard therefore is not a complete database-level delete prohibition.
- Deleting a member/fund relationship or beneficiary can remove historical context needed to explain membership and beneficiary changes.
- Deleting a donation can undermine collection history and reconciliation.
- The reviewed policy snapshot does not show a direct DELETE policy for `v67_payments`; do not generalize these findings to every table.

## Required remediation design

1. Inventory all legitimate correction, duplicate-cleanup, and administrative workflows before changing policies.
2. Prefer status/end-date transitions or audited superseding records over permanent deletion for member/fund relationships and beneficiaries.
3. Preserve financial records; use an explicit, audited reversal/void/correction workflow rather than deleting donations or payments.
4. If permanent deletion is not a legitimate business requirement, remove the corresponding DELETE RLS policies in a reviewed migration and verify the table grants plus RLS behavior together.
5. Add authenticated-role integration tests that attempt DELETE through the Data API for Admin, scoped Treasurer, and unrelated roles. A static migration test is not proof of runtime enforcement.
6. Test all legitimate application flows in an isolated database before rollout. Do not use Production as a test environment.

## Release boundary

- No RLS policy, grant, table, schema, function, or business row was changed.
- No migration was applied.
- No Edge Function was deployed.
- No Preview or Production deployment was created.
- This audit does not authorize deletion, migration, Merge, or Production rollout.
- A separate Supabase test branch was not created because it would incur an hourly charge and the user declined paid resource creation.

## Source references

- `supabase/migrations/20261201023222_v70_enforce_fund_and_levy_write_permissions.sql`
- `supabase/migrations/20261129155700_v67_member_relations_and_legacy_meta.sql`
- `supabase/migrations/20261201024835_v70_prepare_donations_and_adapter_schema.sql`
- `supabase/functions/v70-sync/index.ts`

The regression test added with this document pins the current migration-source policy shape and confirms that the Sync allowlist still disables permanent deletion. It is a source baseline only; it does not query Production or prove live authorization behavior.
