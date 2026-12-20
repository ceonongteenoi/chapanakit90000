# API-to-Database Implementation Matrix

Status: **Traceability/design artifact only. No route, RPC, migration, policy, Edge Function or production integration was implemented.**
Date: 2026-12-20
Target: `rebuild/parallel-v1-blueprint`
Canonical project: `yskgbuytmmwhpdgdvgzz`

## 1. How to read this matrix

- **Existing object** means an object observed in the read-only V67/V70 catalog/source inspection. Its presence does not certify that it is safe for direct API exposure.
- **Existing function** means an Edge Function observed in the project. The function may not implement the proposed route or the complete controls in this matrix.
- **Proposed command/RPC** means a design target only; it is not deployed.
- **RLS checkpoint** names the scope that must be verified against current policies at implementation time. It does not claim a particular policy is already sufficient.
- **Gate**: G0 = design/metadata traceability; G1 = implement in isolated non-production; G2 = security/concurrency/failure tests; G3 = separately approved staging integration; Production = separate explicit approval.
- No API is authorized to use a service-role client as a substitute for caller authorization. If privileged service access is required, the function must re-derive identity, role, scope and purpose before every operation.

## 2. Identity and authorization foundation

| API area | Existing source of truth | Proposed server boundary | RLS / security checkpoint | Status |
|---|---|---|---|---|
| Staff authentication | Supabase Auth | Validate bearer token; resolve active `v67_profiles` | Confirm profile is active and role/scope cannot be forged by client | Existing Auth/profile; facade proposed |
| Staff role/capability | `v67_profiles` | Central authorization helper derives role and permission overrides | Verify each operation and object; do not rely on UI gating | Existing profile; helper proposed |
| Tambon/fund scope | `v67_profiles.tambon_id`, `v67_tambons`, `v67_funds` | Resolve allowed tambon/fund set server-side | Confirm row policies and joins enforce both object and parent scope | Existing metadata; route guard proposed |
| Member portal identity | `v67_member_portal_credentials`, `v67_member_portal_sessions`, `v67_member_portal_events` | Continue separate `member-portal` session protocol | Keep direct anon/authenticated access denied; derive member ID from session | Existing function/session model; route adaptation unverified |
| Staff administration | `v67_profiles`, Supabase Auth | Use `v67-user-admin` authority path only | Verify active Admin profile before privileged Auth/profile changes | Existing function; proposed facade integration |
| Legacy staff administration | Legacy `staff-admin` | Do not use for new API work | Reconcile app_metadata authority with profile authority before any reuse | Legacy; excluded |

## 3. Read API mapping

| Proposed API | Existing table/view candidates | DTO / query boundary | RLS and privacy checks | Gate |
|---|---|---|---|---|
| `GET /api/v1/overview` | `v67_members`, `v67_applications`, `v67_funds`, `v67_payments`, `v70_donations`, `v67_expenses`, `v67_claims`, `v67_levy_rounds`, `v67_levy_items`, `v67_notification_outbox` | Server aggregate only; no raw row fan-out to browser | Scope every aggregate by authorized fund/tambon; avoid small-cell disclosure and PII | G1 |
| `GET /api/v1/members` | `v67_members`, `v67_member_funds`, `v67_tambons`, `v67_funds` | Minimal member list DTO | Exclude national-ID material, DOB, phone, address, notes and beneficiary data by default | G1 |
| `GET /api/v1/members/{id}` | `v67_members`, `v67_member_funds`, `v67_member_beneficiaries` | Purpose-specific detail projection | Object-level tambon/fund scope; separately authorize sensitive and beneficiary fields | G1/G2 |
| `GET /api/v1/applications` | `v67_applications`, `v67_members`, `v67_funds`, `v67_tambons` | Narrow list DTO; resolve fund from approved relational mapping | Do not return raw `applicant_data`; verify both applicant and application scope | Blocked pending fund mapping |
| `GET /api/v1/applications/{id}` | `v67_applications`, `v67_documents`, `v67_approval_requests` | Form-version-specific field allowlist | Sensitive fields and evidence references are purpose- and scope-bound | Blocked pending original form contract |
| `GET /api/v1/funds` | `v67_funds`, `v67_tambons`, `v67_app_settings` | Fund configuration DTO | Filter active/visible funds and expose only permitted settings | G1 |
| `GET /api/v1/finance/summary` | Payments, donations, expenses, claims, levy rounds/items | Aggregate DTO with as-of timestamp | Fund/tambon scope and role-specific financial visibility | G1/G2 |
| `GET /api/v1/payments` | `v67_payments`, `v70_donations`, `v67_members`, `v67_funds` | Separate-source union DTO; preserve source type and source ID | Do not imply shared persistence or shared receipt uniqueness | G1 |
| `GET /api/v1/claims` | `v67_claims`, `v67_claim_beneficiaries`, `v67_documents` | Claim summary DTO; beneficiary detail separately authorized | Hide bank data by default; scope evidence and beneficiary rows | G1/G2 |
| `GET /api/v1/expenses` | `v67_expenses`, `v67_claims`, `v67_funds`, `v67_tambons` | Expense list/detail DTO | Verify fund/tambon and approval/payout visibility | G1 |
| `GET /api/v1/notifications` | `v67_notification_outbox` | Recipient-scoped notification DTO | Recipient ownership or explicit audited Admin capability | G1/G2 |
| `GET /api/v1/audit-events` | `v67_audit_events` | Metadata-only audit DTO | Admin/Auditor scope; immutable read model; no payload secrets | G1/G2 |
| `GET /api/v1/reports/{id}` | Domain tables above; private report artifact storage to be designed | Server-generated, redacted report artifact | Revalidate requester scope at generation and retrieval; private expiring artifact | Blocked pending export storage design |

## 4. Write API mapping

| Proposed API / command | Existing write targets | Proposed transaction / RPC boundary | Mandatory invariant | Gate |
|---|---|---|---|---|
| `POST /api/v1/members` | `v67_members`, `v67_member_funds`, `v67_member_beneficiaries` | Proposed `member_create_v1` command | Duplicate identity resolution; field allowlist; actor/scope; audit atomicity | G1/G2 |
| `PATCH /api/v1/members/{id}` | Same member tables | Proposed `member_update_v1` command | Expected version; field-level capability; reason for privileged corrections | G1/G2 |
| `POST /api/v1/applications/{id}/submit` | `v67_applications`, `v67_documents`, `v67_approval_requests` | Proposed transactional application command | Trusted fund mapping; same-member/same-fund active uniqueness; cross-fund warning; welfare guard | **Blocked** |
| `POST /api/v1/applications/{id}/review` | `v67_applications`, `v67_approval_requests`, `v67_audit_events` | Proposed `application_review_v1` | State/version validation; reviewer authority; no unauthorized self-review/approval | Blocked pending workflow mapping |
| `POST /api/v1/applications/{id}/decide` | Same application/approval/audit tables | Proposed `application_decide_v1` | Approval matrix, independent authority, reason/evidence, atomic audit | Blocked pending workflow mapping |
| `PATCH /api/v1/funds/{id}` | `v67_funds`, `v67_app_settings` | Proposed `fund_config_update_v1` | Admin/authorized capability, version check, preserve fund semantics, audit | G1/G2 |
| `POST /api/v1/payments/record` | `v67_payments` or `v70_donations` as appropriate | Proposed atomic `payment_record_v1` | Idempotency, ledger consistency, amount validation, sequence allocation, audit/outbox | **Blocked pending transaction design** |
| `POST /api/v1/payments/{id}/reverse` | Source payment/donation + adjustment/reversal representation to be confirmed | Proposed `payment_reverse_v1` | Never hard-delete; reason, approval, immutable original linkage | Blocked pending reversal model |
| `POST /api/v1/receipts/issue` | Payment/donation source + receipt snapshot/document model to be confirmed | Proposed `receipt_issue_v1` | Approved group/fund sequence; uniqueness across both sources; immutable snapshot | **Blocked pending reconciliation** |
| `POST /api/v1/receipts/{id}/void` | Receipt lineage model to be confirmed | Proposed `receipt_void_v1` | Reason, actor, original number retained, reissue lineage | Blocked pending receipt model |
| `POST /api/v1/claims/{id}/transition` | `v67_claims`, `v67_claim_beneficiaries`, `v67_approval_requests`, `v67_audit_events` | Proposed `claim_transition_v1` | State machine, authority, evidence, beneficiary privacy, audit atomicity | G1/G2 after lifecycle mapping |
| `POST /api/v1/expenses` | `v67_expenses` | Proposed `expense_create_v1` | Scope, amount, category, payee minimization, idempotency, audit | G1/G2 |
| `POST /api/v1/expenses/{id}/transition` | `v67_expenses`, `v67_approval_requests`, `v67_audit_events` | Proposed `expense_transition_v1` | Expected version, approval/payout separation, no hard delete | G1/G2 after lifecycle mapping |
| `POST /api/v1/documents/upload-intent` | `v67_documents` + private `docs` bucket | Proposed server-issued upload intent and finalize command | Parent record scope, MIME/size/checksum, object ownership, legal hold | **Blocked pending Storage fix** |
| `GET /api/v1/documents/{id}/download` | `v67_documents` + private `docs` bucket | Proposed server-authorized download | Document ID lookup, matching metadata, parent scope, purpose, version, hold | **Blocked pending Storage fix** |
| `POST /api/v1/notifications` | `v67_notification_outbox` | Proposed transactional enqueue + worker | Recipient scope, dedupe key, retry/dead-letter, delivery-time recheck | G1/G2 |
| `POST /api/v1/reports` | Scoped domain queries + private artifact storage to be designed | Proposed report job/outbox | Allowlisted filters, redaction, request audit, expiry | Blocked pending artifact design |
| `POST/PATCH /api/v1/admin/users` | Supabase Auth + `v67_profiles` | Existing `v67-user-admin` may be reused only through reviewed facade | Active Admin check, least privilege, no role escalation, audit | G1/G2 after contract verification |

## 5. Existing Edge Function mapping and gaps

| Existing function | Observed responsibility | Proposed use | Gap / restriction |
|---|---|---|---|
| `v67-user-admin` | Staff account administration; verifies JWT and checks active Admin in `v67_profiles` | Candidate backend for admin-user commands | Verify full request schema, audit behavior and error contract before Rebuild integration |
| `member-portal` | Separate member authentication/session and own-member portal operations | Keep as isolated member API boundary | Do not accept caller-supplied member identity; test expiry, revocation, rate limits and enumeration resistance |
| `v70-sync` | Allowlisted sync command and operation ledger | Do not use as general domain API without hardening | Ledger and business write are separate requests; application is present in the deployed v70-sync entity allowlist, but generic status writes lack a dedicated state machine; uncertain outcome recovery is still needed |
| `staff-admin` | Legacy staff admin using Auth app_metadata role | Excluded from new design | Competing role authority versus `v67_profiles`; reconcile before any use |
| `admin-users` | Listed active function; request-authentication path requires separate inspection | No assumed role in new API until code review | Name/inventory alone does not establish endpoint semantics or authorization safety |

No proposed route is assumed to exist just because a similarly named Edge Function is deployed.

## 6. RLS and policy verification checklist by domain

| Domain | Existing protection observed | Required verification before API implementation |
|---|---|---|
| Profiles | Profile role/active helpers and role-scoped policies | Inactive user denied; caller cannot update own role/scope; Admin operations audited |
| Members | RLS enabled; member/fund/tambon relationships exist | Negative tests for out-of-tambon and cross-fund access; PII columns never over-returned |
| Applications | RLS role/permission/tambon policies exist | Fund identity mapping; same-fund duplicate invariant; welfare command guard; applicant JSON field minimization |
| Payments/donations | Separate tables and distinct constraints | Treasurer scope; cross-source sequence uniqueness; no direct browser write; reversal-only corrections |
| Claims/expenses | Existing domain tables and role policies | Claim/expense scope; beneficiary bank detail minimization; approval/payout separation |
| Documents | Private `docs` bucket and `v67_documents` metadata | Object policy must bind object to metadata and parent scope; current observed role-only object checks are insufficient |
| Notifications | Outbox table and recipient-related policies | Sender authorization, recipient scope, delivery worker revalidation, dedupe and dead-letter |
| Audit | `v67_audit_events` with restricted read | Append-only mutation guard; atomic audit on protected write; chain verification |
| Sync ledger | `v70_sync_operations` direct client access denied | Server-only ledger; operation key ownership; payload hash conflict; uncertain result recovery |

## 7. Blocking dependencies and order of work

| Priority | Dependency | Why it blocks | Required exit evidence |
|---|---|---|---|
| P0 | Approved original application form and field dictionary | Prevents inventing or losing official fields | Signed-off template/version and field-to-storage mapping |
| P0 | Trusted application-to-fund relational mapping | Current `v67_applications` has no first-class `fund_id` | Reviewed migration/design and backfill reconciliation plan |
| P0 | Same-fund active application invariant | Current observed indexes do not enforce required rule | Concurrency-safe unique invariant tested with parallel submissions |
| P0 | Welfare collection-only server guard | Existing RLS does not prove all command paths enforce business restriction | Negative tests against every write route and direct function path |
| P0 | Document object-level authorization | Current Storage policies do not visibly mirror document-row scope | Out-of-scope object download/upload denied at Storage and API |
| P0 | Financial transaction/idempotency design | V70 ledger/domain writes are separate requests | Failure-injection proof for atomic or deterministic recovery |
| P1 | Receipt sequence reconciliation | Payment and donation uniqueness differ | Approved sequence scope and collision proof across both tables |
| P1 | Role/authority matrix | Reviewer, approver, Treasurer and Admin boundaries need formal sign-off | Approved capability + separation-of-duties matrix |
| P1 | Notification worker and report artifact design | Durable delivery/export security not established by table existence | Retry/dead-letter and private artifact access tests |

## 8. Implementation sequence

1. Freeze this mapping against the reviewed schema snapshot; any schema drift requires a refreshed read-only inspection.
2. Approve the original application form field dictionary and fund mapping before enabling application APIs.
3. Implement the authorization helper and read-only minimal DTO facade first in an isolated non-production project.
4. Implement negative RLS/object-scope tests before any write route.
5. Implement application command with a concurrency-safe same-fund invariant and welfare guard.
6. Implement financial/receipt transaction and idempotency recovery; do not reset receipt numbers during this work.
7. Fix Storage metadata/object scope and validate uploads/downloads.
8. Implement notifications, reports and admin facade with audit.
9. Run API-01..API-40, security tests, concurrency tests, failure injection, backup/restore and synthetic UAT.
10. Obtain explicit approval for staging integration; Production remains separately gated.

## 9. Verification boundary

This is a traceability document based on prior read-only source/schema discovery. It does not create migrations, policies, routes, RPCs, Edge Functions, buckets or records. No member-level records, secrets or private document contents were accessed. No Preview, Merge, Deploy or Production write was performed.


## P0. Security remediation phase map

See `P0-SECURITY-REMEDIATION-PLAN.md` for the staged implementation plan. P0-A binds Storage objects to document metadata and parent scope; P0-B removes workflow transitions from generic sync and direct Data API writes; P0-C denies routine financial hard deletes and introduces audited reversal/archive commands. All work is staging-only until separately approved. Application duplicate uniqueness is blocked pending normalization of the missing first-class fund relationship.
