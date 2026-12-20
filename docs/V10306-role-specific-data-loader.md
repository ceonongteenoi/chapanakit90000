# V103.06 — Role-Specific Data Loader and Completeness Contract

Status: architecture proposal for owner review. This document is based on repository documentation and source-contract tests, not a live Supabase Production inspection. It does not implement loaders, change permissions, or certify deployed behavior.

## 1. Objective

The current repository contract describes a shared loader that requests 17 resource groups together through one `Promise.all`. That design is unsuitable for non-Admin roles when RLS intentionally returns different resource visibility by role and scope:

- one denied resource can reject the entire load;
- treating 401/403 as an empty array can make incomplete screens look complete;
- financial totals and arrears can be wrong if a required source is missing;
- broad projections can expose sensitive applicant, beneficiary, identity, document, profile, or notification data.

V103.06 proposes a role- and screen-specific loading architecture with explicit completeness states. It is a prerequisite design for any future non-Admin staff experience; it does not authorize opening the current Admin-only Production login/session gate.

## 2. Governing principles

1. **Server authorization remains authoritative.** UI navigation, route guards, manifests, filters, and hidden controls are not security boundaries.
2. **Admin retains full access.** Admin remains able to reach all operational modules and funds. Sensitive cross-scope actions still require reason and audit where defined.
3. **Non-Admin requires three independent checks:** current role capability, explicit exact-fund assignment where the resource is fund-scoped (V103.05), and any applicable tambon/ownership restriction.
4. **No broad all-table load for non-Admin.** Load only resources required by the active screen and role.
5. **No silent empty fallback.** 401/403, network failure, timeout, schema mismatch, and partial pagination must remain distinguishable from a successful empty result.
6. **No misleading totals.** A report or total is valid only when every declared required source and page is complete for the same scope and snapshot window.
7. **Least-data projection.** Select only fields required by the screen. Sensitive fields require a separately reviewed DTO and explicit capability.
8. **Fail closed.** Missing manifest, unknown resource, unknown role, missing scope, or unresolved fund produces restricted/unavailable state, not a permissive fallback.
9. **Member portal is separate.** Do not route Member through the staff loader; resolve the member identity server-side and return only minimal own-record data.
10. **Welfare fund remains collection-only.** No application, eligibility, or application-read path for the welfare fund is enabled by this proposal.
11. **Preserve Admin-only Production staff login** until role-specific manifests, field projections, server enforcement, completeness semantics, and disposable integration tests pass.
12. This is a design artifact only. No schema, SQL, RLS, Storage, Edge Function, Auth, runtime, Production data, Preview, or deployment change is authorized.

## 3. Current source baseline

The repository's `docs/v101-role-scoped-read-loader-gate.md` describes the shared loader as fetching these 17 resource groups:

1. tambons
2. funds
3. members
4. member-fund links
5. member beneficiaries
6. applications
7. payments
8. claims
9. claim beneficiaries
10. expenses
11. levy rounds
12. levy items
13. profiles
14. notification outbox
15. audit events
16. app settings
17. donations

The source-contract test `tests/v101-role-scoped-loader-gate.test.mjs` asserts that the Production staff login and session revalidation remain Admin-only and that the existing adapter still uses a broad `Promise.all` loader. This establishes repository source expectations only; it is not a live Production check.

The same role-read document records important policy distinctions: application reads are Admin or scoped Registrar; profile reads are not universally available; beneficiary and document resources are sensitive; and default permission keys do not override table RLS or record scope.

## 4. Proposed loading architecture

### 4.1 Three layers

**A. Screen manifest (client presentation contract)**

For each role and screen, declare:
- resource key and endpoint/query contract;
- required or optional status;
- exact approved field projection identifier;
- pagination and ordering contract;
- scope dimensions (fund, tambon, own-member, organization aggregate);
- completeness rule and freshness target;
- permitted fallback UI;
- whether the data may contribute to totals.

The client manifest is not authority. It must be matched to a server-enforced capability and projection.

**B. Server authorization and query boundary**

For every request:
- derive authenticated actor and current active profile from trusted server-side state;
- resolve current role and capability;
- derive canonical resource fund and tambon from the record/parent, not client-supplied values;
- enforce V103.05 explicit fund assignment for non-Admin fund-scoped resources;
- apply ownership and row-level policy;
- select only the approved fields;
- return a structured result with scope, completeness, pagination, and request correlation metadata;
- record sensitive reads and privileged cross-scope actions according to the approved audit policy.

**C. Screen assembler**

The screen assembler:
- requests only that screen's declared resources;
- tracks each resource state independently;
- waits for all required resources before showing a complete view;
- may render an explicitly partial, non-financial view only where the manifest permits it;
- never turns an authorization error into an empty dataset;
- never calculates totals from partial, stale, mixed-scope, or unverified data.

### 4.2 Suggested resource result states

| State | Meaning | UI behavior |
|---|---|---|
| `not_requested` | Resource is not part of this screen | Do not show as empty; no request expected |
| `loading` | Request is in progress | Show loading state |
| `complete` | All required rows/pages loaded for declared scope | May render and contribute to totals if manifest permits |
| `empty_complete` | Successful, complete query with zero authorized rows | Show a genuine empty state |
| `restricted` | Server returned 401/403 or capability/scope denial | Show access-restricted state; do not retry as broader query |
| `partial` | Some pages or independent optional sources loaded, but completeness is not met | Label incomplete; exclude from totals |
| `stale` | Data exceeded the declared freshness window or scope version changed | Mark stale; refresh before sensitive action or totals |
| `error` | Network, server, parsing, or contract failure | Show error; do not substitute empty data |
| `invalid_contract` | Unknown resource, projection, scope, or response version | Fail closed and log safe diagnostic |

A response containing zero rows is `empty_complete` only when the server confirms successful authorization and all pages are exhausted. An empty array alone is not sufficient evidence.

### 4.3 Completeness envelope

A future endpoint should return a stable envelope (illustrative contract, not executable API or schema):

- resource key and contract version;
- request/correlation ID;
- actor scope fingerprint or server-issued scope version (not a client-editable authority claim);
- server-resolved scope descriptor;
- approved projection identifier;
- data rows;
- page cursor and `has_more`;
- completion state;
- snapshot/as-of marker where supported;
- safe error category where not successful.

Do not expose internal policy expressions, other users' identifiers, sensitive record existence, or raw database errors in this envelope. Do not let the client submit a scope fingerprint as proof of authority.

## 5. Role and screen manifest proposal

This is a planning matrix, not a grant of permissions. Existing RLS and V103.03 capabilities remain independently controlling. Every P0/conditional item needs field-level review, explicit scope, and tests.

| Role | Initial screen groups to design | Data boundary | Explicit exclusions / prerequisites |
|---|---|---|---|
| Admin | All five areas: Members, Finance, Funds, Reports, System | Full operational scope across all funds/tambons | Preserve full authority; sensitive cross-scope operations reason + audit |
| Executive | Overview and approved aggregate reports | Organization/fund aggregates only unless a field-level use case is approved | No raw applicant payload, beneficiary PII, unrestricted profile directory, proof bytes, or hidden operational write path |
| Treasurer | Finance workbench, assigned-fund members/payment context, receipt and reconciliation views | Exact assigned funds + approved tambon constraints | No implied access to every same-tambon fund; no role/user administration |
| Collector | Collection intake and own collection activity | Exact assigned collection funds and minimal member lookup needed to collect | No broad member directory, proof read/replace, void/refund, unrestricted export, or administration by default |
| Registrar | Member registry and application intake/review | Explicit assigned application funds and applicable tambon scope | Minimized application DTO only; no raw `applicant_data` broad load; welfare application disabled |
| Auditor | Approved audit/reconciliation read views | Explicit assigned review funds/tambons or approved aggregate scope | Read-only; proof visibility and sensitive fields require separate approval |
| Member | Separate member portal | Own verified member identity and approved own-record summary | No staff loader, other-member search, staff notes, ID-card value, proof, or unrestricted payment history |

Reviewer is not a confirmed repository role. Do not create a Reviewer manifest until the owner confirms whether Reviewer is an Auditor alias or a distinct role.

### 5.1 Screen-level manifest requirements

Each screen manifest must declare, at minimum:

- role and screen identifier;
- required capability keys;
- resource dependencies, including transitive shell/drawer/action dependencies;
- exact projection IDs for each resource;
- row scope and fund-assignment requirement;
- required versus optional resource classification;
- pagination completion rules;
- freshness and invalidation behavior;
- total/aggregate eligibility;
- restricted/partial/error presentation;
- actions that require a fresh server authorization check.

A screen must not declare a resource optional merely to avoid an RLS denial if the resource is needed to make its displayed numbers or decisions correct.

## 6. Sensitive data and projection rules

The loader must not fetch broad rows and then hide columns in the browser. Field minimization must happen at the server/query boundary.

| Resource | Projection rule |
|---|---|
| Members | Only fields needed for the task; ID-card and bank identifiers masked or omitted unless an exact operation requires them |
| Applications | No generic raw `applicant_data`; Registrar workflow uses a minimized, audited DTO with separately approved fields |
| Member beneficiaries / claim beneficiaries | Exclude from generic lists; require purpose-specific access and field review |
| Payments | Return only fields required for the role's financial task; distinguish oversight summary from mutation-capable ledger view |
| Proof / documents | Metadata and bytes have separate permissions; parent payment/application scope must be rechecked for each read |
| Profiles | No all-staff enumeration unless explicitly authorized; self-read and administrative directory are separate |
| Notification outbox | No raw message bodies or recipient secrets in general dashboards |
| Audit events | Purpose-specific projection; avoid copying sensitive payloads into event listings |
| App settings | Expose only settings needed by the screen; secrets and integration credentials never enter browser state |
| Donations | Separate from payment ledger semantics and totals unless a report explicitly defines their relationship |
| Claims / expenses / levy | Independent resource capabilities, scope, lifecycle, and totals contract; no inference from generic dashboard access |

Any masked field must remain masked in exports, logs, print views, search indexes, and error payloads—not only in the on-screen table.

## 7. Financial totals and report integrity

### 7.1 Total eligibility

A total may be presented as complete only if:
- every required resource is `complete` or `empty_complete`;
- every required page/cursor has been exhausted;
- all source rows resolve to the same approved fund/tambon/organization scope;
- no source returned restricted, partial, stale, error, or invalid-contract state;
- aggregation uses a defined as-of/snapshot window or a documented consistency strategy;
- duplicate joins and multi-fund allocations are handled according to an approved accounting definition.

If any required condition fails:
- do not display a numeric total as though complete;
- do not silently display zero;
- show “ข้อมูลยังไม่ครบ — ไม่คำนวณยอดรวม” or an equivalent explicit unavailable state;
- preserve any separately approved aggregate returned by a trusted server-side aggregation endpoint only if that endpoint certifies its scope and completeness.

### 7.2 Partial screens

A partial screen may be allowed only for non-decision informational content explicitly marked optional in its manifest. It must display which sections are unavailable and must not permit actions whose preconditions depend on missing data.

A partially loaded payment ledger must not support reconciliation, receipt issue, void/refund, or financial export.

### 7.3 Cross-fund and multi-fund reports

- Each fund partition must be authorized independently.
- A consolidated report is available to non-Admin only if the actor has explicit assignment and report capability for every included fund, or the server provides a separately approved aggregate projection.
- Never infer access to a second fund from the first fund's assignment or shared tambon.
- Do not add donations to payment totals unless the report definition explicitly calls for it.
- A missing/null fund legacy row must be excluded from fund totals and surfaced as unresolved, not guessed into a fund.

## 8. Cache, session, and invalidation

- Cache keys must include authenticated actor identity, current role/capability version, fund assignment version, tambon/ownership scope version, projection ID, screen, filters, and pagination cursor.
- Do not use a shared cache key across staff roles or scopes.
- On role downgrade, account suspension, assignment revocation/expiry, or permission override change, invalidate affected caches and re-check authorization server-side.
- Do not treat cached rows or a previously signed URL as continuing authority.
- Before a sensitive write, export, proof read, or receipt operation, re-authorize against current server state.
- A failed refresh must not silently preserve an old “complete” financial total; mark it stale and disable dependent actions.
- Log scope/version mismatch safely without exposing sensitive row contents.

## 9. Failure handling and observability

Use stable safe error categories such as:
- `unauthenticated`
- `inactive_actor`
- `capability_denied`
- `fund_assignment_missing`
- `scope_denied`
- `resource_unavailable`
- `rate_limited`
- `contract_mismatch`
- `upstream_error`
- `incomplete_pagination`

Do not reveal whether another member or payment exists when access is denied. Avoid raw SQL, policy text, tokens, secrets, ID-card values, or full applicant payloads in logs.

Operational monitoring should track request IDs, role class, resource key, coarse outcome, latency, pagination completion, and safe scope identifiers. Sensitive read auditing must follow an approved policy and minimize personal data.

## 10. Required test plan

These are proposed acceptance tests. None are claimed to have run as part of this document.

### 10.1 Role and scope matrix
- All seven established roles: Admin, Executive, Treasurer, Registrar, Collector, Auditor, Member.
- Four tambons, multiple funds per tambon, central funds, and null-fund legacy fixtures.
- Same-tambon Fund A versus Fund B: assignment to A must not reveal B.
- Central fund requires explicit assignment for non-Admin.
- Member portal resolves only the authenticated member's own record.
- Role override deny takes precedence where repository helper specifies; invalid override fails closed.
- Inactive actor, stale session, role downgrade, assignment revocation, and expiry deny immediately on server re-check.

### 10.2 Resource completeness
- Required resource returns 403: screen restricted; no zero/empty fallback.
- Optional resource returns 403: only explicitly permitted non-financial section may be omitted and visibly marked unavailable.
- Successful zero-row response with exhausted pagination: genuine empty state.
- First page succeeds but next page fails: partial; exclude from totals.
- Network timeout, malformed response, unknown resource, projection mismatch: error/invalid contract.
- One screen's failure must not poison unrelated screens.
- Broad all-resource loader is not called for non-Admin role.
- Admin full module access remains intact.

### 10.3 Financial integrity
- Required payment source denied or incomplete: no total.
- Payment and allocation pages have mismatched scope: no consolidated total.
- Null-fund payment: unresolved, excluded from fund totals.
- Duplicate join or multi-fund allocation fixture: totals follow approved accounting definition without double count.
- Stale cache after assignment removal: no data/actions remain accessible.
- Export endpoint independently enforces the same scope and completeness rules.

### 10.4 Privacy and evidence
- Raw `applicant_data` never appears in generic list response.
- Registrar receives only approved minimized fields.
- Beneficiary, ID-card, bank, proof, document bytes, notification body, and secrets are excluded unless separately approved.
- Proof metadata and proof bytes have separate authorization checks.
- Direct URL or cached object reference cannot bypass parent-record authorization.
- Error and log payloads contain no sensitive data.

### 10.5 Test layers and evidence
1. Static source-contract tests verify manifest declarations, no broad loader path for non-Admin, projection allowlists, and fail-closed state handling.
2. Disposable PostgreSQL tests verify RLS and row-scope predicates with synthetic records.
3. Disposable Supabase integration tests verify Auth/JWT, PostgREST, Storage, signed URLs, and Edge Functions.
4. UI integration tests verify incomplete/restricted/stale states and disabled dependent actions.
5. Role-by-role acceptance walkthroughs use synthetic records only.

Static tests and disposable PostgreSQL smoke tests do not certify deployed Production parity. Do not claim end-to-end success without actual run evidence for the exact commit and environment.

## 11. Implementation sequence and release gates

### Phase 1 — Inventory
- Map all 17 current resource dependencies and their transitive consumers in navigation, drawers, actions, reports, and print views.
- Inventory current repository RLS, helper permissions, exact field usage, and endpoint paths.
- Compare deployed catalog only through a separately approved read-only process; no live inspection is performed by this proposal.

### Phase 2 — Define manifests
- Produce one manifest per role and screen, with exact resource list, projections, scope, required/optional status, completeness, and freshness.
- Review PII and financial definitions with the owner.
- Confirm Reviewer/Auditor and Executive boundaries.

### Phase 3 — Server/query contracts
- Define server-enforced endpoints or query services with current actor, capability, fund assignment, and row scope checks.
- Define minimized application DTO and sensitive evidence read contracts.
- Define stable response/error envelopes and pagination guarantees.

### Phase 4 — Disposable implementation
- Implement behind a non-Production feature flag in a verified disposable environment.
- Keep Production login/session gate Admin-only.
- Test every positive and negative case in Section 10.
- Verify Admin retains full module capability and cross-scope audit behavior.

### Phase 5 — Shadow comparison and acceptance
- Compare existing Admin results with proposed Admin manifests for equivalent scope and totals.
- Exercise synthetic non-Admin actors; report unexpected allow/deny differences.
- Confirm no partial total, PII leakage, or cross-fund access.
- Obtain explicit owner approval for each role cohort and screen before any rollout proposal.

### Phase 6 — Controlled rollout / rollback
- Only after separate approval, enable one role/screen cohort at a time.
- Preserve the Admin-only fallback gate as a kill switch.
- On any completeness, scope, privacy, or total discrepancy, disable the affected cohort and return to restricted state.
- Rollback must not delete data, rewrite financial records, renumber receipts, or remove audit history.

## 12. Owner decisions required

1. Confirm whether Executive should receive aggregate-only reports or any member-level projections.
2. Confirm whether Auditor's screen may include payment proof metadata or bytes.
3. Confirm Registrar's exact application fields and workflow actions.
4. Confirm Collector's minimum member lookup fields and whether first proof attachment is ever permitted.
5. Confirm Treasurer's finance views and whether reports may consolidate multiple explicitly assigned funds.
6. Confirm Reviewer is an Auditor alias or a separate role.
7. Confirm the freshness window and snapshot consistency expected for financial reports.
8. Confirm which optional non-financial sections may render while another section is restricted.
9. Confirm which sensitive reads require audit events and the retention policy.

## 13. Release recommendation and explicit non-authorization

**Current recommendation: NO-GO for opening non-Admin Production staff login or enabling role-specific business writes.**

This document changes no application runtime, SQL, schema, migration, RLS, Storage, Edge Function, Auth, secrets, role, assignment, member/payment record, or Production data. No live Supabase query was performed. No Vercel Preview, Deploy, or Production operation was performed. No Merge or implementation is authorized.

The next artifact should be V103.07 — a source-to-screen dependency inventory and exact projection contract, before writing runtime code.