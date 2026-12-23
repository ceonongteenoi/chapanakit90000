# V103.58 — Live Treasurer Authorization Surface Inventory

Date: 2026-12-23
Source: read-only catalog inspection of Supabase project yskgbuytmmwhpdgdvgzz. No application rows or Storage object names were read.

## Confirmed identity and permission model
- public.v67_profiles contains user_id, app_role, tambon_id, member_id, permission_overrides and is_active.
- public.v67_funds contains tambon_id, is_central and is_active.
- No per-user-to-fund assignment relation exists in the inspected public/private table catalog.
- private.v67_profile_role(), private.v67_profile_tambon() and private.v67_has_permission() derive active profile values using auth.uid().
- v67_has_permission allows explicit permission_overrides to override role defaults. Therefore a permission override is a capability switch, not a fund-scope boundary; the future assignment predicate must be ANDed independently.
- RLS is enabled on v67_profiles, v67_funds, v67_member_funds, v67_payments, v67_claims, v67_levy_rounds, v67_levy_items and storage.objects. FORCE ROW LEVEL SECURITY is false on these inspected tables.

## Confirmed Treasurer scope gaps against approved Option B

| Surface | Current policy behavior | Required Option B behavior |
|---|---|---|
| v67_funds | Treasurer read/insert/update/delete uses same profile tambon and non-central status, with operation permissions on most writes | Require active per-user assignment to that exact fund for every Treasurer operation |
| v67_member_funds | Read/write requires member tambon and fund tambon match profile; non-central fund | Require assignment to canonical fund, plus existing member/fund consistency checks |
| v67_levy_rounds | Treasurer read/write/delete uses fund tambon and non-central status | Require assignment to levy_round.fund_id |
| v67_levy_items | Treasurer access joins item -> levy_round -> fund and checks tambon/non-central; read also checks member tambon | Require assignment to the round's canonical fund and retain member/fund consistency checks |
| v67_payments SELECT | Permission + member in profile tambon; fund assignment is not checked | Resolve payment.fund_id and require assignment to that exact active non-central fund |
| v67_payments UPDATE | Permission + member in profile tambon; fund is accepted when central OR its tambon equals member tambon | Require exact active assignment and explicitly deny central funds |
| v67_claims SELECT | claims.read + claim tambon equals profile tambon; v67_claims.fund_id has a canonical FK to v67_funds.id | Require assignment to the claim's canonical fund; deny null/unassigned fund for Treasurer |
| v67_claims UPDATE | Treasurer + claim tambon equals profile tambon; no explicit operation permission in the inspected policy | Require an approved claims.update capability AND assignment to v67_claims.fund_id; otherwise deny Treasurer update |
| v67_expenses | Treasurer read/insert/update/delete checks fund tambon and non-central status with expenses permissions, but not individual assignment | Require assignment to expenses.fund_id for every Treasurer operation |
| v70_donations | Treasurer read/insert/update checks fund tambon and non-central status with payment permissions, but not individual assignment; delete is Admin-only | Require assignment to donations.fund_id for Treasurer read/insert/update; keep delete Admin-only |
| storage.objects docs bucket | Treasurer and Registrar can read/insert/update any object in bucket docs based on role, without fund path binding | Define and enforce a canonical document-to-fund mapping before enabling per-fund document access; role-only bucket access is too broad for fund isolation |

## Document and Storage path evidence (repository + live catalog)
- The repository `index.html` uploads binary payloads to the `docs` bucket using a content-derived key shaped as `b:<hash>`, transformed to a two-segment object path. The key is not prefixed with a fund, tambon, member, application or claim identifier. Downloads use signed URLs for that same opaque object key.
- The repository's `v67_documents` metadata table has `member_id`, `application_id`, `claim_id`, `document_type`, `storage_bucket` and `storage_path`, but no `fund_id`. A claim can be joined to its canonical fund through `v67_claims.fund_id`; an application has no normalized fund identity in the reviewed core schema; a member may have more than one fund relationship. Therefore none of those nullable references is a universally safe substitute for a canonical document-to-fund link.
- The live `docs_read`, `docs_insert` and `docs_update` Storage policies are role-only after checking `bucket_id='docs'`; they do not bind an object to a fund or tambon. `docs_delete` is Admin-only.
- Consequence: do not retrofit a path-prefix policy around the existing opaque hash. First introduce a canonical metadata mapping that can identify the fund and owning record, migrate/associate existing documents safely, then make Storage policies verify the metadata mapping for the exact object. Until that mapping and rollout are tested, per-fund Treasurer document access remains closed; do not broaden or silently break current document behavior.

## Additional observations
- The generic v70-sync Edge Function validates active profile, then uses the caller's bearer token for PostgREST writes through userDb. Those writes still encounter the relevant RLS policies; the service key is used for the operation ledger. A per-fund authorization design must therefore update both RLS and any trusted endpoints that use service-role writes for business records.
- The repository copy of supabase/functions/v70-sync/index.ts is not proof of deployed v70-sync v7 behavior; the existing V103.22 drift audit remains a release gate.
- The current profile model has one app_role and one tambon_id per user. This design therefore supports Treasurer assignments within that single profile tambon. Multi-tambon Treasurer portfolios are explicitly out of scope.
- No actual member, payment, claim or Storage object records were queried.

## Required implementation order
1. Confirm full FK graph and deployed Edge Function behavior; no writes.
2. Define the authoritative private assignment table and Admin-only grant/revoke RPC.
3. Define one private security-definer predicate that accepts only a canonical fund id and checks active profile, Treasurer role, permission, active assignment, active/non-central fund and same-tambon boundary.
4. Update all relevant SELECT/INSERT/UPDATE/DELETE policies so both USING and WITH CHECK enforce the predicate. Avoid OR branches that bypass the assignment predicate.
5. Decide whether claims, documents and Storage are in Treasurer scope; until then do not widen those surfaces.
6. Build synthetic PostgreSQL tests for assigned/unassigned/cross-tambon/central/revoked/inactive/forged-input cases and all child-resource joins.
7. Reconcile and test the deployed Edge Function before release.

## Non-actions
This is a read-only Production catalog inventory. No schema, policy, function, Storage object, Auth setting, member/payment/claim row, Preview, Merge or deployment was changed.
