# V101.76 — Sync and PostgREST fund-purpose readiness audit

Status: source-level audit and regression contract only. No runtime code, SQL, migration, RLS, grants, Auth, Storage, RPC, Edge Function deployment, or Production data changes.

Date: 2026-12-19  
Repository: `ceonongteenoi/chapanakit90000`  
Supabase project: `yskgbuytmmwhpdgdvgzz`

## 1. Scope

This follow-up isolates the checked-in `v70-sync` source path and its interaction with the already identified direct PostgREST boundary. It does not repeat the Production RLS policy inventory in V101.74. Its purpose is to prevent the repository source snapshot from being mistaken for an enforced fund-purpose boundary.

## 2. Source facts

The reviewed source contains these write allowlists:

| Sync entity | Business table | Fund-related fields |
|---|---|---|
| application | `v67_applications` | `applicant_data` JSON payload |
| payment | `v67_payments` | `member_id`, `fund_id` |
| claim | `v67_claims` | `member_id`, `fund_id` |
| member_fund | `v67_member_funds` | `member_id`, `fund_id` |
| donation | `v70_donations` | fund-level `fund_id`, no required member link |

The Sync source authenticates the caller and checks that the profile is active. Business-table INSERT/UPDATE/DELETE requests use a Supabase client carrying the caller JWT. A separate service-role client writes the `v70_sync_operations` ledger.

The source currently has no database-owned fund-purpose predicate in its own validation path. Its field allowlists validate permitted column names and value shapes; they do not establish that a selected fund is membership-purpose or that the member is linked to that fund.

Application fund selection remains nested in `applicant_data.funds[]`. The current application write transport in `index.html` remains disconnected: the source regression contract expects only the `v70SyncRequest` declaration and no business-form call site.

## 3. Security interpretation

1. A caller-JWT write still depends on the target table's live RLS policies and database constraints.
2. The Sync allowlist is not an alternative to direct PostgREST controls. A user with table grants may reach PostgREST without invoking Sync.
3. The service-role operation ledger and caller-JWT business write are separate requests in the reviewed source. A business mutation and ledger completion are not one PostgreSQL transaction.
4. The checked-in file is a reviewed source baseline, not proof of the currently deployed Edge Function version.
5. The absence of a source-level purpose check is not evidence that a particular user successfully wrote a prohibited row. No JWT write attempt was performed.

## 4. Required authoritative behavior

Before enabling the relevant application or financial write paths:

- A database-owned purpose classification must be authoritative; unknown/unclassified funds fail closed for membership operations.
- Application INSERT/UPDATE must validate every submitted `applicant_data.funds[]` entry at a trusted database boundary.
- Member-fund links, member-linked payments, and claims must require an approved membership-purpose fund and the approved member/fund relationship.
- Collection-only fund-level donations and expenses must remain supported without inventing a member relationship.
- Admin must obey the same purpose boundary while retaining the broad operational permissions explicitly granted to Admin.
- Direct PostgREST and Sync/API requests must produce the same allow/deny result.
- Accepted business writes and immutable audit must share the approved transaction boundary. Rejected writes must not leave a business row, receipt allocation, or partial audit event.

## 5. Disposable integration test matrix

Run only against an isolated PostgreSQL/Supabase environment with synthetic rows and disposable JWTs.

| Actor / route | F5 membership link | F5 member payment | F5 claim | F5 application | F5 fund-level collection |
|---|---:|---:|---:|---:|---:|
| Admin / direct PostgREST | Deny | Deny | Deny | Deny | Allow only with approved scope |
| Registrar / direct PostgREST | Deny | Deny | Deny | Deny | Allow only with approved scope |
| Treasurer / direct PostgREST | Deny | Deny | Deny | Deny | Allow only with approved scope |
| Admin / Sync | Deny | Deny | Deny | Deny | Allow only with approved scope |
| Registrar / Sync | Deny | Deny | Deny | Deny | Allow only with approved scope |
| Treasurer / Sync | Deny | Deny | Deny | Deny | Allow only with approved scope |

Additional cases:

- Unknown or unclassified purpose fails closed.
- Membership-purpose fund with valid role, tambon scope, and member link follows existing rules.
- Missing or ended member-fund relationship follows the separately approved historical payment/claim rules.
- Duplicate within the same membership fund is rejected; cross-membership-fund duplicate remains warning/review only.
- F4 remains inactive and is not implicitly classified.
- Same operation key + same payload cannot create duplicate business rows under concurrent requests.
- Rejected operations leave no partial operation record, receipt allocation, or audit event.
- Accepted operation, business row, and audit event commit atomically.
- Direct PostgREST attempts remain blocked even if Sync is bypassed.

## 6. Test coverage added by this change

The companion Node source-contract test checks:

- The Sync allowlists that carry fund references and application JSON.
- Business writes continue to use the caller JWT.
- The operation ledger and business mutation are separate in the current source baseline.
- Browser application transport remains disconnected pending end-to-end security tests.
- The current Sync source does not yet claim to enforce collection-only purpose.

These are source regression assertions only. They are not substitutes for PostgreSQL integration, real JWT/RLS, concurrency, or deployed-function verification.

## 7. Explicit non-actions

- No F1/F2/F3 purpose was inferred.
- No SQL, migration, schema, RLS, grant, trigger, RPC, Auth, Storage, or Edge Function was changed.
- No JWT write attempt or Production data mutation was performed.
- No Preview, Merge, or Deploy was performed.
- This PR does not authorize or imply approval for a Production migration or Edge Function rollout.
