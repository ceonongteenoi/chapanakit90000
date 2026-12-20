# V101.74 — Production database boundary audit for collection-only welfare fund

Status: read-only Production audit and documentation only. No SQL, schema, RLS, grant, Auth, Storage, RPC, Edge Function, or real-data changes were made.

Audit date: 2026-12-19  
Project: `yskgbuytmmwhpdgdvgzz`  
Repository source reviewed: `main` after the V101.73 frontend guard merge.

## 1. Purpose

V101.73 excludes the legacy Lad Bua Khao welfare fund (frontend key `F5`) from membership UI and member arrears calculations. This audit checks whether the same collection-only boundary is enforced when authenticated users write directly through PostgREST/RLS.

The fund is a collection-only fund under the current business rule. It must remain usable for fund-level collections and expenses, but must not become a member-enrollment, member-payment, or claim fund. Admin's broad operational role does not waive this business classification.

## 2. Production facts observed (read-only)

The live `v67_funds` row matching `กองทุนสวัสดิการตำบลลาดบัวขาว` has:

- `fund_code = LAD_BUA_KHAO`
- `is_active = true`
- `is_central = false`
- `tambon_id = NULL`
- `legacy_meta` contains the `entry_fee` key.

The repository's current legacy mapping identifies this row as `F5`. The database UUID is deliberately not repeated in this design document.

RLS is enabled on the reviewed operational tables. Authenticated has table-level INSERT/UPDATE/SELECT grants on the reviewed tables; RLS is therefore the row-level gate, not a substitute for a business-purpose constraint.

## 3. Confirmed policy gaps

### 3.1 `v67_member_funds`

Production INSERT policy allows Admin without a fund-purpose predicate. The Treasurer branch checks same-tambon member and a non-central fund whose `tambon_id` equals the caller's tambon. Since the welfare fund is non-central with NULL `tambon_id`, that Treasurer branch does not match this fund; Admin remains able to create the relationship directly.

The lifecycle trigger only requires a newly inserted relationship to reference an active fund. It does not reject a collection-only fund. Because the welfare fund is active, the trigger does not establish the required membership boundary.

### 3.2 `v67_payments`

Production INSERT policy allows Admin without a fund-purpose predicate. The non-Admin branch verifies member tambon and either a central fund or a fund whose tambon matches the member's tambon. The collection-only fund is non-central with NULL tambon, so that branch does not match it; Admin remains able to create a member-linked payment against the welfare fund.

The table's foreign keys verify that the member and fund exist, but do not verify that the member is enrolled in that fund or that the fund permits member-linked payments.

### 3.3 `v67_claims`

Production INSERT policy allows Admin, or a Registrar with `claims.create` and a matching claim tambon. The observed policy does not verify that `fund_id` is a membership fund or that the member has an active `v67_member_funds` relationship for that fund.

The foreign keys verify that the referenced member and fund exist. They do not enforce the business relationship between them. A same-tambon Registrar may therefore be able to submit a claim referencing the collection-only fund if the other policy conditions are met.

### 3.4 `v67_applications`

Production INSERT policy checks `applications.create` and Admin/tambon scope. The fund choice is stored inside `applicant_data`; the inspected table constraints do not validate a fund-purpose classification inside that JSON payload.

The UI excludes F5, but the database policy does not independently reject an application payload that names F5. This is a potential direct-write path, not evidence that such an application currently exists.

## 4. Scope of evidence and limitations

- The policy definitions, grants, RLS flags, relevant table constraints, and the member-fund lifecycle trigger were inspected from Production using SELECT/catalog queries only.
- No applicant or member PII was queried.
- No authenticated test JWT was used to attempt a write. Therefore this document records policy-level reachability and missing predicates, not a successful exploit or a claim that a specific user has exercised the path.
- The repository `supabase/functions/v70-sync/index.ts` is explicitly labelled as a reviewed source baseline and not the deployed Edge Function. Its allowlist is not proof of deployed behavior.
- The deployed Edge Function must not be treated as the sole boundary because authenticated PostgREST table grants and RLS remain independently reachable.

## 5. Required remediation design (not applied)

1. Introduce an authoritative, database-owned fund-purpose classification. Do not infer it from display names or frontend constants. Unknown or missing purpose must fail closed for membership operations.
2. Enforce that only membership-purpose funds can be referenced by `v67_member_funds`, member-linked `v67_payments`, and `v67_claims`, including Admin paths. Keep collection-only funds valid for fund-level donations/collections and expense accounting.
3. Validate application fund selection at a trusted server/database boundary. If `applicant_data` remains JSON, parse and validate every selected fund server-side; do not rely on browser checks.
4. Validate member/fund relationship consistency for claims and member-linked payments, including active membership where required by the approved business rules.
5. Preserve Admin's broad operational authority while keeping the collection-only business boundary, append-only audit, and transaction guarantees non-bypassable.
6. Keep the current UI guard as defense in depth, not as the authorization authority.

## 6. Required test matrix before Production rollout

- Admin cannot create an F5 `member_funds` relationship.
- Treasurer cannot create an F5 relationship, regardless of same-tambon scope.
- Admin cannot create a member-linked F5 payment.
- Treasurer cannot create a member-linked F5 payment.
- Admin and eligible Registrar cannot create an F5 claim.
- An authorized Registrar cannot submit an application containing F5 in any supported payload representation.
- Unknown fund-purpose values fail closed for all membership operations.
- Admin and authorized Treasurer can still record allowed fund-level collections/expenses for F5.
- Membership funds continue to follow the existing two-fund duplicate rule and fund/tambon scope.
- Direct PostgREST attempts and Edge Function attempts are both tested with disposable authenticated JWTs.
- Audit records are written in the same transaction as accepted mutations; rejected mutations leave no business or audit partial state.

## 7. Rollout gates

No migration, policy/grant change, RPC deployment, Edge Function deployment, or Production write is authorized by this document. Before any implementation:

1. Review the authoritative fund-purpose model and the exact schema impact.
2. Build a migration and rollback plan without replaying historical destructive migrations.
3. Test the full role/fund/tambon matrix in a disposable PostgreSQL/Supabase environment.
4. Verify both direct PostgREST and Sync/API paths.
5. Obtain explicit approval for the exact Production migration and Edge Function rollout.

V101.73 frontend protection remains useful, but the database boundary is not yet complete.
