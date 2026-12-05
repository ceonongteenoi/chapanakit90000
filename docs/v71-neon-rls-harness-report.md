# V71 Neon RLS and Audit Harness Report

Date: 2026-12-04  
Status: **Staging-only test evidence; not a production approval**

## Environment

- Neon project: `chapanakit-v70-dev` (`misty-bread-88296708`)
- Disposable branch: `v71-auth-rls-harness` (`br-snowy-grass-bibx6rc3`)
- Compute endpoint: `v71-auth-rls-harness-compute` (`ep-morning-flower-bipsqo0g`); suspended after testing.
- The branch was created from the Neon development project, not from Supabase Production. It may contain development data and must not be treated as a production-data clone.
- Authentication was simulated with transaction-local JWT claim settings and PostgreSQL role switching. This is **not** an end-to-end Supabase Auth test.

## Work performed in the disposable branch

A provisional RLS test policy set was added for the following 17 tables:

- `v67_profiles`, `v67_members`, `v67_tambons`, `v67_funds`, `v67_member_funds`, `v67_member_beneficiaries`, `v67_payments`
- `v67_claims`, `v67_claim_beneficiaries`, `v67_expenses`, `v67_applications`, `v67_documents`, `v67_approval_requests`, `v67_audit_events`, `v67_member_requests`
- `v70_donations`, `v70_sync_operations`

Catalog verification confirmed RLS is enabled on all 17 tables. These policies are **experimental harness configuration only**. They have not been promoted to a production migration and require role-by-role review against the actual application permission model.

## Role visibility snapshot

Counts below are from the development-derived harness dataset at test time, including pre-existing development rows and harness fixtures. They are not production totals.

| Test profile | Profiles | Funds | Claims | Expenses | Applications | Documents | Approvals | Audit events |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Admin | 7 | 8 | 2 | 2 | 2 | 1 | 2 | 2 |
| Executive | 1 | 8 | 2 | 2 | 2 | 1 | 2 | 2 |
| Treasurer – tambon A | 1 | 5 | 1 | 1 | 1 | 1 | 0 | 0 |
| Treasurer – tambon B | 1 | 5 | 1 | 1 | 1 | 0 | 1 | 0 |
| Registrar – tambon A | 1 | 0 | 0 | 0 | 1 | 1 | 1 | 0 |
| Auditor | 1 | 8 | 2 | 2 | 2 | 1 | 2 | 2 |
| Member – tambon A | 1 | 0 | 1 | 0 | 1 | 1 | 0 | 0 |

## Tests completed

- Same-tambon member insert/update was accepted for an authorized registrar; cross-tambon member update was blocked.
- Same-tambon claim insert was accepted; cross-tambon claim insert was blocked.
- Same-tambon expense insert was accepted for the authorized treasurer; cross-tambon expense insert was blocked.
- Same-tambon application insert was accepted; cross-tambon application insert was blocked.
- A member could create a request for their own member record; creating a request for another member was blocked.
- Direct authenticated access to `v70_sync_operations` was denied.
- Auditor direct update of `v67_audit_events` was denied by table privileges.
- Admin, executive and auditor read access to the audit stream was exercised; other tested roles did not see audit rows.
- Audit events were recorded for member insert/update, member-beneficiary insert, member-fund insert, donation insert and member-request insert. Actor ID, role and tambon attribution were populated.
- Audit hash verification: **6/6 hashes valid; 6/6 chain links valid**. Audit metadata remained empty; changed-field names were recorded rather than field values.

## Findings and limitations

1. The Neon development-derived branch initially had RLS disabled on many `v67_*` business tables. This differs from the previously inspected Supabase Production state, where RLS was enabled on all public tables. A development clone is therefore not a substitute for a Supabase-compatible staging environment.
2. The policy set in this branch is a test design, not a reviewed production authorization specification. In particular, role grants, central-fund visibility, sensitive beneficiary/document access, approval assignment, and all four tambon boundaries still require explicit product-owner and security review.
3. This run used only two tambon-scoped staff profiles plus global roles and one member profile. It did not exhaustively test all four tambons, all real application roles, permission overrides, inactive profiles, or actual Supabase JWT claims.
4. The audit function equivalent to migration `20261204000100_v71_audit_sync_entity_coverage.sql` was installed in the harness. The three additional sync-entity triggers were tested; four baseline triggers were added manually to emulate the production baseline, and a member-request trigger was added as an extra harness probe. This does not change the migration's scope.
5. Hash-chain integrity and successful audit insertion were verified. An audit-failure injection/rollback test could not be run in this branch because the connected database role was not the owner of `v67_audit_events` and could not create the temporary test trigger. Do not mark that test as passed based on this run.
6. The harness branch did not have the production immutable-audit trigger. The authenticated auditor's inability to update audit rows was verified through ACLs only; trigger-based immutability still needs a compatible staging test.
7. Atomic sync recovery, idempotency replay, backup/restore, receipt lifecycle, journal posting, and production-like concurrent writes were not tested in this run.

## Release decision

- Neon harness RLS tests: partial pass, with the limitations above.
- Production schema/data: untouched.
- Supabase migrations: not applied to Production.
- Edge Functions: not deployed.
- GitHub PR #5: keep Draft; do not merge or deploy until Supabase-compatible staging, full four-tambon role tests, audit rollback/immutability tests, atomic sync recovery tests, and backup/restore evidence are complete.
