# V103.07 — Source-to-Screen Dependency Inventory

Status: read-only source inventory and implementation planning artifact. Source baseline: `main` commit `6e4c34292fd606821857a7b3982891c6caeef0de`; `index.html` blob `50573ffb4a15c7172541e8dd2e0919308e80f91c`. This is not a live Production certification and does not authorize runtime changes.

## 1. Executive summary

The current application is a large single-file frontend (`index.html`, 6,780 lines, approximately 886 KB in the reviewed revision). It builds page renderers from a shared in-memory state object `S`, and the normalized Supabase adapter hydrates that state from 17 resource groups.

The source inventory confirms the central V103 blocker:

- `V67Adapter.load()` requests all 17 tables in one `Promise.all`.
- The adapter returns one combined state object; page renderers consume shared arrays and helper functions rather than isolated, server-scoped screen DTOs.
- The application-read projection currently includes raw `applicant_data`; the source comments explicitly identify this as a broad browser PII read and state that it is not an approved privacy boundary.
- Several shared financial helpers aggregate across all in-memory funds/payments/expenses. They are not safe to reuse for a restricted staff scope without a trusted scoped source and completeness contract.
- Navigation and `can()` checks are presentation gates only. They do not replace RLS or server authorization.
- Production staff login and session revalidation remain Admin-only in source. Keep that gate.

**Recommendation: do not implement a non-Admin role loader by splitting the existing `Promise.all` mechanically.** First define server-side projections and scope contracts, then refactor each page to consume a page-specific view model with explicit completeness metadata.

## 2. Source baseline and method

Reviewed repository source and documents:
- `index.html` at the baseline SHA above.
- `docs/v101-role-scoped-read-loader-gate.md`.
- `tests/v101-role-scoped-loader-gate.test.mjs`.
- `docs/V10304-current-access-source-audit.md`.
- V103.05 and V103.06 architecture proposals.

This review used GitHub repository source only. No live Supabase query, Production browser session, deployed schema inspection, or end-to-end request was performed. Findings below describe the reviewed repository revision, not the current state of deployed infrastructure.

## 3. Current data-loading path

### 3.1 Adapter contract

The normalized adapter is declared at `index.html` around lines 4537–4685.

| Step | Source behavior | Consequence |
|---|---|---|
| Table registry | 17 resource groups in `names` | Shared global dependency set |
| Pagination | Keyset pages of 500 rows; hard stop above 20,000 rows per table | Pagination completion must be explicit; a capped result cannot be assumed complete |
| Ordering | Immutable unique key expected; profiles use `user_id`, app settings use `setting_key`, audit IDs compare as BigInt | Each future endpoint needs a documented stable cursor |
| Read orchestration | `Promise.all(names.map(...))` | One required table denial/failure rejects the combined load |
| Error status | Records `denied` for 401/403 and `failed` otherwise | Status is diagnostic; it does not produce a safe partial page state |
| Projection | Per-table allowlist | Better than `select=*`, but some allowlists still include sensitive fields |
| Mapping | Converts normalized records into legacy-shaped arrays | Page renderers are coupled to the shared legacy state model |
| Snapshot | Adapter comments state keyset pagination is not a transaction snapshot | Cross-table totals may span different moments in time |

The 17 loaded resources are:

1. `v67_tambons`
2. `v67_funds`
3. `v67_members`
4. `v67_member_funds`
5. `v67_member_beneficiaries`
6. `v67_applications`
7. `v67_payments`
8. `v67_claims`
9. `v67_claim_beneficiaries`
10. `v67_expenses`
11. `v67_levy_rounds`
12. `v67_levy_items`
13. `v67_profiles`
14. `v67_notification_outbox`
15. `v67_audit_events`
16. `v67_app_settings`
17. `v70_donations`

### 3.2 Field-projection and privacy findings

The current adapter projection includes the following notable fields:

| Resource | Current selected fields of concern | V103 requirement |
|---|---|---|
| Members | Full name, phone, address, birth date, ID-card last four digits, notes | Create separate directory, collection lookup, and own-member projections; do not expose all fields to every role |
| Member beneficiaries | Name, relationship, phone, age, ID-card last four digits | Exclude from generic page bootstrap; purpose-specific authorization and minimal fields |
| Applications | Raw `applicant_data`, decision note, status, applicant member link | Block generic raw payload; use a minimized server DTO with field-level allowlist and audited purpose |
| Payments | Receipt, member, fund, amount, date, method, collector, notes, status | Separate collector intake, Treasurer ledger, Auditor review, and aggregate projections |
| Claims | Member, fund, death date, cause, amounts, notes | Purpose-specific claim workflow projection; beneficiary details separately authorized |
| Claim beneficiaries | Name, relationship, phone | Exclude from generic lists; separate claim-specific access |
| Profiles | Display name only in the bulk adapter | Do not use this as an all-staff directory; profile identity/role resolution is a separate trusted path |
| Notifications | Recipient identifiers and title | Do not load message bodies or broad recipient information for all roles |
| Audit events | Actor, role, action, entity, changed fields, hash chain | Role/scope filtered and field-minimized audit projection |
| App settings | `setting_value` | Explicit public operational settings allowlist; never expose integration secrets |
| Donations | Receipt, fund, amount, date, method, collector, notes, status | Keep donation semantics separate from payment ledger unless report definition explicitly combines them |

The source comment adjacent to the application projection explicitly states that `applicant_data` is a broad browser PII read, not an approved safe DTO, and that a narrowly scoped server-side read plus append-only audit transaction is still required. This is a confirmed source-level blocker.

## 4. Source-to-screen dependency inventory

This table identifies the current renderer's direct shared-state dependencies and major helper calls. It is a starting inventory, not a completed transitive dependency graph. Actions, drawers, exports, print views, badges, global helpers, and event handlers must be traced before implementation.

| Screen / renderer | Current state arrays or sources observed | Shared helpers / dependencies | V103 target contract |
|---|---|---|---|
| Dashboard — `V.dashboard` | members, settings, claims, applications, audit | `series()`, `fin()`, `balance()`, KPIs, alerts | Admin full view; non-Admin screen-specific aggregate endpoint with explicit scope and completeness |
| Executive Center — `V.executive` | members, claims, applications, payments, expenses | `series()`, `fin()`, member filters | Approved aggregate-only DTO by default; owner must approve any member-level projection |
| Applications — `V.applications` | applications, settings, payments, expenses | `archiveTable()`, `aFilter()`, `appDrawer()`, intake/decision actions | Registrar minimized DTO, exact fund + tambon authorization; no generic raw `applicant_data` |
| Members — `V.members` | views, funds, settings, applications, audit; member/payment details via helpers | `mTable()`, `mFilter()`, `fin()`, `evaluate()`, `memberDrawer()` | Separate minimal directory, authorized member detail, and fund-specific finance subviews |
| Finance — `V.finance` | settings, funds, members, levy rounds/items, payments, claims, expenses | `ledgerTable()`, `fin()`, `fstat()`, `evaluate()` | Exact-fund ledger and scoped member balance DTO; no mixed-scope totals |
| Monthly collection — `V.monthly` | members, funds | `monthlyOf()`, `moTable()`, collection actions | Per-assigned-fund collection manifest; every allocation independently authorized |
| Claims — `V.claims` | settings, members, claims, funds, expenses, levies, payments, applications, fund mapping diagnostics | `evaluate()`, `fin()`, `fstat()`, claim lifecycle actions/drawers | Claim-specific scope; minimize death/beneficiary data; fund assignment and parent relationships |
| Reports — `V.reports` | audit directly; report helper consumes additional state | `report()`, `auditTable()`, CSV/print actions | Each report needs its own source list, field projection, scope, pagination and total contract |
| Audit — `V.audit` | audit events | `auditTable()` | Explicit audit capability and fund/resource scope; minimized changed-field details |
| Settings — `V.settings` | settings, funds, applications, members, audit and schema metadata | settings tabs for rules, intake, funds, users, data; fund balances | Admin-only management surface; split operational settings from account/security administration |
| Cloud / Supabase — `V.cloud` | connector diagnostics and remote counts | `counts()`, `v70SyncProbe()`, backup/sync controls | Admin-only operational diagnostics; no general role exposure |
| V86 Control Center — `V.v85center` | members, applications, payments | KPI calculations | Admin-only or explicitly approved aggregate DTO; inspect every KPI source before role access |
| Admin correction — `V.adminCorrection` | remote relation diagnostics through dedicated loader | `adminCorrectionLoad()`, row mutation controls | Admin-only, reason-bearing, audited; not part of ordinary staff loaders |
| Admin Intelligence Center — `V.adminIntel` | dedicated database-read model | `adminIntelIsDatabaseAdmin()` | Admin-only; real data only; each metric must expose source and completeness |
| Financial Control Center — `V.finControl` | dedicated finance read-table helper | `financialControlReadTable()`, permission checks | Separate server-scoped aggregate/read DTO; no partial financial totals |
| Data Integrity Center — `V.integrity` | current state and dedicated read checks | `dataIntegrityScan()`, `financialControlReadTable()` | Admin-only; diagnostics must disclose source coverage and distinguish unknown from zero |
| Alerts — `V.alerts` | members, settings, applications, claims | `alertList()`, `fin()` | Derive only from authorized scope; no hidden global counts or cross-fund alerts |
| Rules — `V.rules` | members, applications, fund/setting rules | `fin()` and application-form definitions | Public/role-visible policy text must be separated from private operational settings |
| Permissions — `V.perms` | settings, payments, members and permission definitions | role mapping, permission editing | Admin-only; future capability editor must not be mistaken for RLS enforcement |
| Account administration — `V.usersAdmin` / `V.golive` | account/profile endpoints and legacy users state | account loading and profile role checks | Admin-only; trusted `v67_profiles` remains role source; no public self-promotion |
| Member portal — `V.portal` and `mp*` | member-linked profile, payments, claims, applications, beneficiaries, notices | separate portal credential/session/load functions | Separate identity boundary; resolve member server-side; only own-record minimal projection |

### 4.1 Navigation is not the complete route inventory

The current `NAV` list includes dashboard, executive, applications, members, finance, claims, reports, V86 control center, audit, Admin correction, settings, and gap analysis. Later source code inserts monthly collection and cloud/Supabase routes. Settings contains multiple tabs, and the renderer also contains non-primary pages such as alerts, rules, permissions, account administration, Admin Intelligence, Financial Control, Integrity, and member portal.

Therefore, the implementation inventory must include:
- primary routes and dynamically inserted routes;
- tabs and nested views;
- drawers, modals, print views, exports and global search;
- badges and counts rendered in navigation/topbar;
- event actions that open or mutate records;
- background diagnostics and refresh/realtime handlers.

A hidden route or menu item is not an authorization boundary.

## 5. Shared helpers that are unsafe for implicit role scope

### 5.1 Financial aggregation

The reviewed source includes:
- `finForFund(member, fundId)` for one requested fund;
- `fin(member, fundId)` which can combine all member funds and payments;
- `fstat(fund)` which aggregates payments and expenses by fund;
- `balance()` which totals all active funds;
- `series()` which aggregates all settled payments and expenses by month without a role/fund parameter;
- `evaluate()` which depends on member financial and eligibility state.

These helpers operate on the global in-memory `S`. They are useful in the current Admin-wide legacy view but do not enforce an actor's exact fund assignment. Do not pass partially filtered arrays to these helpers and assume their totals are correct. The future server contract must return totals for a declared scope and certify completeness/as-of semantics.

### 5.2 Authorization and presentation

- `renderNav()` hides menu items based on `can()`.
- `A.nav` checks a route permission before changing the current page.
- `renderTop()` conditionally exposes quick actions based on `can()`.
- `v67MapOverrides()` maps database permission overrides to legacy UI permission names.

These are client presentation controls. Supabase RLS and trusted server-side authorization remain authoritative. A permission key does not imply table access or exact-fund assignment.

### 5.3 Session and role source

The reviewed `v67FetchProfile()` obtains `app_role`, `tambon_id`, `permission_overrides`, and `is_active` from `v67_profiles`. Production login and session revalidation reject non-Admin staff until role-scoped RLS and loader parity are verified. Preserve this gate.

## 6. Proposed page manifest order

Implement manifests in dependency-risk order, not visual navigation order:

| Priority | Screen family | Why first / prerequisite |
|---|---|---|
| P0 | Shared shell, session, route actions, badges, global search | Prevent indirect data leakage through shared UI and transitive handlers |
| P0 | Finance and monthly collection | High integrity risk; exact fund assignment, null-fund handling, atomic multi-fund allocation, complete totals |
| P0 | Applications and member detail | Sensitive applicant/beneficiary/ID data; requires minimized server DTO |
| P1 | Claims and evidence | Parent fund resolution, beneficiary and document privacy, lifecycle checks |
| P1 | Reports, exports, Executive Center | Explicit source manifests and completeness; no global aggregate leakage |
| P1 | Audit and alerts | Scope-aware read model and minimized payload |
| P2 | Admin Intelligence, Financial Control, Integrity, Admin correction | Keep Admin-only; dedicated read contracts and audit |
| P2 | Settings, account administration, cloud diagnostics | Keep Admin-only; separate security administration from ordinary operations |
| Separate | Member portal | Own-identity boundary; do not reuse staff loader |

## 7. Required source-to-screen contract for every screen

Before coding a screen, record:

1. Screen ID, role, and required capability keys.
2. Every direct and transitive data dependency, including navigation badge, drawer, modal, export, print, and background refresh.
3. Server endpoint/query owner and exact resource scope.
4. Canonical fund and tambon resolution path.
5. Explicit fund assignment requirement (non-Admin) from V103.05.
6. Exact selected fields and sensitivity classification.
7. Required versus optional resource dependencies.
8. Pagination cursor, row cap, snapshot/as-of semantics, and completeness proof.
9. Empty, restricted, partial, stale, error, and invalid-contract UI behavior.
10. Whether values may contribute to financial totals and under what consistency contract.
11. Write actions and the server-side reauthorization/idempotency/audit requirements.
12. Positive and negative tests, including same-tambon cross-fund denial and revoked assignment.

No screen may be marked ready based only on a successful render or a hidden menu item.

## 8. Blocking issues and source discrepancies to resolve

1. **Raw application payload:** `applicant_data` remains in the global projection. Remove from generic loader only after the Registrar DTO and legacy UI migration are implemented and tested together.
2. **Global state coupling:** page renderers and shared drawers rely on a common `S` object. A role-specific loader needs explicit view models, not a partially populated global state pretending to be complete.
3. **Global totals:** `balance()`, `series()`, and some report/dashboard paths aggregate across all funds. Replace with server-certified scoped aggregates before exposing those screens to non-Admin roles.
4. **Hidden transitive dependencies:** navigation badges, topbar quick actions, global search, exports, drawers, and background refresh must be included in manifests.
5. **Pagination cap:** adapter stops above 20,000 rows per table. Future endpoints need explicit maximum/continuation behavior; never call a capped result complete.
6. **No transaction snapshot:** keyset pagination does not establish a cross-table snapshot. Financial totals need a server-side consistency/as-of contract.
7. **Member portal coupling:** legacy `V.portal` reads from shared state, while a separate `mp*` portal architecture exists. Confirm which path is active in each environment before refactoring; do not accidentally expose the staff loader to members.
8. **Old and normalized paths coexist:** source contains legacy KV compatibility and normalized v67/v70 read paths. Identify the active production data source before any code or migration work; do not assume source branch equals deployed runtime.
9. **Fund assignment absent from profile contract:** V103.05 proposes an explicit relation, but this is not implemented or approved.
10. **Production parity unknown:** repository source does not certify deployed RLS, Auth, Storage, Edge Function, or schema state.

## 9. Recommended next implementation artifact

V103.08 should be a **P0 shared-shell and dependency contract**, including:
- route registry and route permission map;
- topbar/navigation badge dependencies;
- global search index and action dependencies;
- drawers/modals/print/export/background refresh graph;
- a data-leak review of every shared helper and event handler;
- Admin full-access regression requirements;
- non-Admin deny-by-default tests.

After V103.08, prepare the first narrow disposable prototype for one read-only, low-PII screen. Do not begin by opening the Production login gate or by implementing a broad multi-role loader.

## 10. Release gate and explicit non-authorization

**NO-GO for non-Admin Production loader, role login, financial writes, application access expansion, or evidence access changes.**

This artifact is documentation-only. It changes no runtime code, SQL, schema, migration, RLS, Storage, Edge Function, Auth, secrets, roles, assignments, member/payment records, or Production data. No live Supabase query was performed. No Vercel Preview, Deploy, or Production operation was performed. No Merge is requested or authorized.
