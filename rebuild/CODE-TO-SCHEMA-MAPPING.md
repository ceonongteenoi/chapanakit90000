# Code-to-Schema Mapping — Production V100 vs Parallel Rebuild V1

Status: **Read-only source inspection; no Production writes or deployment.**
Observed on: 2026-12-20
Repository: `ceonongteenoi/chapanakit90000`
Production source inspected: `main/index.html` (blob `afebd1d725a295952c80f1b6ed81bca8b4b385ed`)
Parallel UI inspected: `rebuild/app/index.html` (blob `592a49db1f3cf005297501b2fc5574fe4e3e0896`)
Supabase project: `yskgbuytmmwhpdgdvgzz`

## 1. Executive result

The Production V100 UI and the Parallel Rebuild V1 UI are not yet connected to each other.

- Production V100 contains a normalized V67/V70 read adapter, Supabase Auth integration, member portal transport, staff user administration transport, and a prepared V70 sync transport.
- Production V100 explicitly disables legacy KV synchronization (`legacyKvDisabled: true`) and marks normalized business data as read-only in its login/read path.
- The V70 sync transport is defined in the Production source but has no business-form call site in the inspected file. The client-side allowed entity set also omits `application`, even though the deployed Edge Function supports it.
- Parallel Rebuild V1 has nine top-level page sections (overview, members, applications, funds, finance, receipts, reports, notifications, admin), but its content is synthetic fixtures and browser-memory state. No Supabase client, REST call, Auth call, or Edge Function call is present in that UI file.
- Therefore, the Rebuild is a design/prototype surface, not a live replacement. No page can yet be certified as using Production records.

## 2. Production page-to-domain mapping

| Production feature/domain | Existing schema / service | Observed mapping and limits |
|---|---|---|
| Staff identity and session | Supabase Auth + `v67_profiles` | Staff sign-in validates Auth user then reads `user_id, display_name, app_role, tambon_id, permission_overrides, is_active`. The UI treats `v67_profiles` as role authority, not Auth user metadata. |
| Tambon and fund setup | `v67_tambons`, `v67_funds`, `v67_app_settings` | V67 adapter reads active tambon and fund configuration. Fund display key maps from `legacy_id || fund_code || id`; legacy metadata still supplies several historical fee/intake settings. |
| Member registry | `v67_members`, `v67_member_funds`, `v67_member_beneficiaries` | Adapter maps normalized member rows to legacy UI shape. National-ID ciphertext/hash are excluded; last four digits are selected. However DOB, phone, address, and notes are currently selected into the browser DTO. |
| Application intake/review | `v67_applications`, `v67_documents`, `v67_approval_requests` | Adapter selects `applicant_data` JSONB directly and maps it to the legacy UI's `data` object. This is a broad browser-side personal-data read, explicitly acknowledged in the source as not privacy-minimized. Application fund is not a first-class column in the observed table. |
| Payment/receipt history | `v67_payments`, `v70_donations` | Both are mapped into one legacy payment-list projection, but remain separate source tables. Payment records link member and fund; donations use `legacy_member_id` text and fund. |
| Claims and beneficiaries | `v67_claims`, `v67_claim_beneficiaries` | Adapter maps claim and first beneficiary summary; full claim-beneficiary identity/bank details are not selected in this read projection. |
| Expenses and disbursements | `v67_expenses` | Adapter maps expense, payee, amount, status, and linked claim. |
| Levy rounds | `v67_levy_rounds`, `v67_levy_items` | Adapter maps rounds and member items. |
| Notifications | `v67_notification_outbox` | Current broad read projection returns recipient identifiers, title, timestamp and status; body/payload are excluded. |
| Audit history | `v67_audit_events` | Adapter reads event metadata projection and maps hash-chain fields. Audit table has read policy for Admin/Auditor; mutation protection must remain DB-enforced. |
| Member self-service | `member-portal` Edge Function | Uses a separate member token/session protocol; member credentials, sessions and events are denied to direct anon/authenticated table access. Portal reads the member's own paid payment history. |
| Staff account administration | `v67-user-admin` Edge Function | Platform JWT verification enabled. Function validates Auth token, then checks active Admin role from `v67_profiles` before privileged Auth/profile operations. |
| Normalized write transport | `v70-sync` Edge Function | Platform JWT verification enabled; allowlisted entity/field maps, status validation, idempotency ledger and user-token RLS write path. It is prepared but not wired to the inspected Production business forms. |
| Legacy compatibility | `kv` + private `docs` Storage bucket | KV read fallback is Admin-only when normalized member/application tables are empty. Legacy KV sync remains disabled. Blob tokens are stored in private bucket `docs`; a fallback path can fetch token data from KV. |

## 3. Rebuild V1 page-to-schema target map

This is a proposed binding map, not an implemented connection.

| Rebuild V1 page | Candidate existing objects | Required server-side adapter before use |
|---|---|---|
| Overview | members, applications, funds, payments, expenses, claims, levy rounds, outbox | Aggregated, scope-filtered reporting DTO; no browser-side raw table fan-out |
| Members | members, member_funds, member_beneficiaries, tambons | Member list/detail projections with field-level minimization and audit |
| Applications | applications, documents, member_requests, approval_requests | Application DTO based on the verified original paper form; server-side duplicate check and workflow transition command |
| Funds | funds, tambons, app_settings | Fund configuration DTO with explicit fund/tambon and collection-only policy |
| Finance | payments, donations, expenses, claims, levy rounds/items | Transactional ledger commands, idempotency, reconciliation and immutable correction/reversal history |
| Receipts | payments, donations, documents | Receipt issuance snapshot and sequence service; current receipt-number constraints differ by source table |
| Reports | domain views/queries across all listed tables | Server-side aggregate endpoints, scoped export, redaction and report snapshot/version |
| Notifications | notification_outbox | Transactional enqueue and durable worker; recipient-scope validation and delivery-state machine |
| Admin | profiles, app_settings, approval_requests, audit_events, sync_operations | Server-side Admin commands, approval authority, audit and health diagnostics; no direct client role grants |

## 4. Confirmed schema and constraint implications

### Applications
- `v67_applications` columns include `applicant_member_id`, `applicant_data` JSONB, `tambon_id`, `status`, timestamps and decision note; there is no top-level `fund_id` column in the observed schema.
- Observed unique indexes are on primary key, `application_no`, and `legacy_id`; there is no unique constraint/index implementing same-member + same-fund active application blocking.
- Current RLS read policy permits Admin, or Registrar with `applications.read` in the assigned tambon. Insert/update policies check application permissions and tambon but do not inspect fund category or welfare collection-only state.
- The V70 sync Edge Function includes an `application` entity and allows application payload/status fields, but the Production client transport's allowlist omits `application`. Do not turn it on until fund identity, duplicate guard, original form fields, and workflow authority are resolved.

### Member/fund relationships
- `v67_member_funds` has a unique index on `(member_id, fund_id)`. This protects duplicate membership relationships at the database level.
- It does not by itself prove same-fund duplicate application blocking, nor cross-fund warning behavior at application intake.

### Payments and donations
- `v67_payments.receipt_no` has a unique index across that table.
- `v70_donations.receipt_no` has no matching unique receipt-number index in the inspected index inventory.
- The two tables must not be collapsed. A per-group/per-fund numbering reset cannot be safely designed from the current indexes alone; sequence scope, historical numbers, void/reissue rules and collision behavior need an approved reconciliation.
- The Production adapter combines both sources for display, which is a presentation union, not a common persistence model.

### Sync ledger
- `v70_sync_operations` has a unique index on `(user_id, operation_key)`.
- The Edge Function writes the pending ledger row using a service-role client, then writes the business row using a user-token client subject to RLS, then finalizes the ledger in a separate request. These are not one database transaction. A business write may succeed while ledger finalization fails; the function returns a specific uncertain-result response. Recovery must inspect the existing operation key before retrying.

## 5. Security and data-protection findings

### P1 — Broad browser-side PII read in application adapter
The V67 adapter explicitly selects raw `v67_applications.applicant_data` into the browser. It also selects member DOB, phone, address and notes. The source itself says the application projection is a known broad PII read and is not an approved safe DTO. Read-only does not make this access privacy-minimized. Before Rebuild integration, replace this with narrow server-side list/detail DTOs, purpose-bound access, audit, and field-level redaction. Do not simply copy this adapter into Rebuild.

### P1 — Storage object policy does not mirror document-row scope
The `docs` bucket is private. Its object policies allow:
- SELECT for Admin, Executive, Auditor, Registrar and Treasurer;
- INSERT/UPDATE for Admin, Registrar and Treasurer;
- DELETE for Admin.
The inspected object policies check bucket and role, but do not bind each object path to a `v67_documents` row or enforce that row's member/application/claim tambon scope. The metadata table has its own scope-aware RLS, but that does not automatically scope Storage object access. Before rollout, add a server-mediated object authorization path or a policy that safely verifies the matching document metadata and caller scope. Also define MIME, size, path ownership, version and legal-hold checks.

### P1 — Application policy gap
The application table's RLS policies do not implement same-fund duplicate rules, cross-fund warnings, or welfare collection-only restrictions because fund identity is currently inside JSONB rather than a first-class relational key. These rules must be enforced by a trusted server command with a concurrency-safe database invariant after the original field contract and fund model are confirmed.

### P2 — Sync ledger/business write are separate transactions
V70 sync uses separate service-role and user-token requests. The ledger's unique key gives retry recognition, but does not make the ledger and domain write atomic. Keep uncertain-result recovery; add a transactional RPC or an outbox/command table design before using this for high-value financial workflows.

### P2 — CORS wildcard on Edge Functions
The inspected `v70-sync`, `member-portal`, `v67-user-admin` and `staff-admin` sources return `Access-Control-Allow-Origin: *`. Authentication is still checked in the function or platform gateway, so wildcard CORS alone is not proof of unauthorized data access. However, production origins should be restricted where practical and CORS should not be treated as an authentication control.

### P2 — Legacy staff-admin function uses a different authority source
The active `staff-admin` function (verify_jwt=true) checks `auth.user.app_metadata.app_role/app_active`, whereas `v67-user-admin` checks active `v67_profiles.app_role/is_active`. The current V100 UI points to `v67-user-admin`; keep the legacy function out of new integrations unless its role source is reconciled. Avoid two competing authorities.

### P2 — Receipt constraints differ
A unique global receipt number exists on `v67_payments`, but no corresponding unique receipt-number index was observed on `v70_donations`. A shared display list must not be mistaken for a shared numbering guarantee.

## 6. Integration decisions

1. Do not connect Rebuild V1 directly to PostgREST tables from the browser.
2. Build a server-side API facade with explicit DTOs and domain commands.
3. Reuse the existing V67/V70 schema; do not duplicate the 25 public tables.
4. Resolve application fund identity from an approved relational mapping before enabling application writes.
5. Implement same-fund duplicate blocking at the database/command boundary; cross-fund matches remain warnings only.
6. Keep welfare application commands disabled while the welfare process is collection-only.
7. Keep financial writes and receipt issuance transactional and idempotent; inspect operation ledger before retry after uncertain outcomes.
8. Enforce document access at both metadata and object-storage layers.
9. Keep Admin fully capable within scope while requiring reason, actor, evidence and immutable audit for privileged actions.
10. Keep all work on the parallel branch until the user explicitly approves Preview, Merge, Deploy or Production changes.

## 7. Verification boundaries

- Source inspection and metadata/DDL catalog queries only.
- No member-level rows, applicant JSON, national-ID data, document bytes, access tokens, or secret values were read.
- No live API business endpoint was called.
- No RLS bypass test or authenticated-role impersonation was run.
- No file upload/download, Auth mutation, SQL write, migration, Edge Function deployment, or Storage change was performed.
