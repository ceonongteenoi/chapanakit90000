# V103.04 — Current Access-Control Source Audit

Status: read-only repository source audit based on the current `main` tree at `d4e463ce33d27e6243884ed028a58b28b3834333`. Findings describe repository source and tests only. They do not certify deployed Production parity or prove that a user has accessed data outside their authority.

## 1. Executive summary

The repository already contains substantial role, permission, row-scope, member-portal, and RLS work. The main remaining risk is not absence of all access controls; it is the gap between the intended capability model and what can safely be enabled in the current application architecture.

**Current release posture: keep Production staff login Admin-only.** The repository's role-scoped read-loader gate and regression tests explicitly preserve this restriction because the shared browser loader fetches 17 resources together. Opening non-Admin staff login before a role-specific loader and completeness contract exist could cause either a failed whole-page load or misleading partial financial totals.

Three important gaps remain:
1. A staff profile carries one tambon scope, but the reviewed schema does not contain an explicit profile-to-fund assignment relation. Tambon equality must not be treated as authority for every fund in that tambon.
2. Applications contain a sensitive `applicant_data` payload. Registrar access must use a minimized, separately authorized read DTO; direct broad table loading is not an acceptable substitute.
3. Payment-proof and document access need a consistent parent-record authorization predicate, including explicit fund assignment, not only a tambon match or a role label.

## 2. Repository evidence inventory

| Area | Evidence on main | What it establishes |
|---|---|---|
| Role model | `v67_profiles`, permission helper migration, role-read docs/tests | Seven role families exist in repository design: Admin, Executive, Treasurer, Registrar, Collector, Auditor, Member. |
| Permission evaluation | `private.v67_has_permission(text)` | Admin is evaluated first; non-Admin overrides/defaults are fail-closed. A permission key alone does not bypass table RLS. |
| Application reads | Migration `20261217074639_tighten_application_read_to_admin_and_scoped_registrar_20261217.sql` | Application SELECT is Admin or Registrar with `applications.read` and matching tambon. |
| Member and finance reads | V67 core RLS and V70 scope migrations | Reads use role, permission, ownership, and/or tambon predicates depending on resource. |
| Member portal | `supabase/functions/member-portal/`, member-portal migrations/tests | Separate member-facing credential/session/rate-limit architecture exists in source; it is not the same as staff access. |
| Payment proof | V101.91/V101.92/V102.16/V102.17/V102.26/V102.27 docs and tests | Prior audits identify proof lifecycle, fund-scope and legacy compatibility gaps; design docs do not prove deployed behavior. |
| Runtime loader | `index.html`, `docs/v101-role-scoped-read-loader-gate.md`, `tests/v101-role-scoped-loader-gate.test.mjs` | The current shared loader requests 17 resources together; Production login/session gate remains Admin-only. |
| Test evidence | `tests/postgres/v101-rls-runtime.sql`, role matrix and storage tests | Synthetic/disposable PostgreSQL and static source assertions exist. These are not live Supabase Production JWT/Storage/Edge Function tests. |

## 3. Verified source findings

### 3.1 Production staff login gate

The existing role-readiness documentation and source regression tests assert both:
- `sbStaffLogin()` rejects a Production staff profile whose role is not `admin`.
- `v67RevalidateSession()` rejects a non-Admin role in Production.

This is an intentional safety gate, not a defect to remove casually. It remains necessary while the full shared loader expects resources that non-Admin RLS policies may deny.

**Decision:** retain Admin-only Production staff login until a role-specific resource manifest, exact field projections, row-scope rules, and completeness behavior are implemented and tested.

### 3.2 Shared 17-resource loader

The role-scoped loader documentation inventories a single `Promise.all` load of 17 resource groups, including members, applications, payments, claims, expenses, levy records, profiles, documents, audit events, settings, notifications, and donations.

Consequences:
- One denied resource may reject the whole load.
- Converting 401/403 into an empty array would hide access failures.
- Financial totals, arrears, and reports must not be calculated from partially loaded resources.
- A role-specific loader must declare required/optional resources per screen, exact columns, row scope, PII classification, and explicit unavailable/error states.

No page-scoped loader should be introduced merely because one renderer appears to have few direct state references; shared navigation, drawers, hooks, and actions have transitive dependencies.

### 3.3 Application privacy boundary

The latest application-read policy in repository source is limited to Admin or a Registrar with `applications.read` and matching `tambon_id`. Executive, Auditor, Treasurer, and Collector are not included in that SELECT policy, regardless of default permission keys.

The application row contains `applicant_data`, which may carry identity, address, contact, and beneficiary data. The existing role-read matrix therefore blocks generic browser loading and requires a minimized read DTO/endpoint before Registrar access.

**Decision:** do not widen application SELECT to additional roles and do not expose raw `applicant_data` through a broad list query.

### 3.4 Existing role names versus proposed role matrix

The repository's current seven-role model is:
- Admin
- Executive
- Treasurer
- Registrar
- Collector
- Auditor
- Member

V103.03 used the label “Reviewer / Auditor” as a proposed role family and also included Executive. The current repository does not establish a distinct Reviewer role. Treat Reviewer as an unresolved business label, not an existing assignable role, until the owner confirms whether it is an alias for Auditor or a separate role.

### 3.5 Tambon scope is not fund assignment

The reviewed `v67_profiles` model stores one role and one nullable `tambon_id`; it has no explicit per-user fund assignment relation. Funds independently carry `tambon_id` and `is_central`, and payments carry a nullable `fund_id`.

Prior source audits and tests identify a material distinction:
- A matching tambon does not prove that a Treasurer is assigned to every fund in that tambon.
- Central funds and payments with null `fund_id` require explicit treatment.
- Some V70 document/payment paths were found to check parent tambon without proving exact fund assignment.

This is a design/policy gap identified in source review, not evidence of an observed unauthorized access incident.

**Decision:** keep non-Admin fund-sensitive writes and proof operations disabled until an explicit assignment model or an equally strong approved authorization source is implemented and tested. Admin-wide authority remains a separate privileged path with reason and audit for sensitive cross-scope actions.

### 3.6 Member portal boundary

The repository has separate member-portal functions, credential/session migrations, rate-limit modules, and tests. Do not reuse a staff loader or staff role as the member's authority. The member portal must resolve the authenticated portal identity to its linked member server-side and return only the approved minimal response.

A short code or birth year must not be treated as sufficient identity proof without the dedicated credential and abuse-control review.

### 3.7 Test coverage and its limits

Existing repository coverage includes:
- Static source assertions for role defaults, policy predicates, and Production login gate.
- Disposable PostgreSQL RLS smoke tests with synthetic identities/records.
- Tests for four tambons and seven role fixtures.
- Contract tests for member-fund boundaries, payment-proof roles, document lifecycle, and storage authorization.

These are useful regression controls. They do **not** establish:
- that every repository migration has been applied to Production;
- that the deployed Supabase policy catalog matches the repository;
- live Supabase Auth/GoTrue/PostgREST JWT behavior for all roles;
- deployed Storage signed URL and direct-object access parity;
- deployed Edge Function authorization parity;
- successful end-to-end role walkthroughs against the real Production environment.

The live catalog comparison must be a separately authorized read-only inspection with credentials handled through the approved secure connection, never pasted into chat.

## 4. V103.03 capability matrix reconciliation

| V103.03 proposal | Current source status | Required action before implementation |
|---|---|---|
| Admin full administration | Consistent with repository Admin-first helper and user requirement | Preserve; audit sensitive cross-scope actions and verify deployed parity. |
| Executive oversight | Some global read paths exist in repository RLS; applications are excluded by latest policy | Define exact data projections and distinguish aggregate reports from PII. |
| Treasurer finance | Permission and tambon-scoped reads exist; no explicit per-fund assignment relation in reviewed profile schema | Resolve exact fund assignment, central fund, null fund, and historic reassignment semantics. |
| Collector collection | Role defaults and selected payment paths exist; no implied authority for every proof/document operation | Enumerate collection writes and evidence attach permissions independently. |
| Registrar applications | Scoped application SELECT exists in migration; raw payload is sensitive | Build and test minimized application DTO and audited access. |
| Reviewer/Auditor | Auditor is a repository role; Reviewer is not confirmed as a separate role | Owner must confirm alias versus separate role before mapping grants. |
| Member | Separate member portal architecture exists | Keep own-member resolution and minimal DTO separate from staff routes. |
| Per-fund scope | Not represented by the reviewed profile-to-fund schema relation | Design and test an explicit assignment source before fund-sensitive non-Admin operations. |

## 5. Prioritized implementation backlog

### P0 — Required before opening non-Admin Production staff login
1. Preserve the Admin-only Production login/session gate.
2. Define the final role vocabulary, including Reviewer versus Auditor.
3. Build role- and screen-specific read manifests with exact columns and required/optional semantics.
4. Replace the all-or-nothing shared data dependency only after transitive shell/drawer/action dependencies are mapped.
5. Ensure 401/403 is an explicit restricted/unavailable state, never an empty dataset.
6. Verify that no finance/report total is shown unless every required source is complete.
7. Build disposable JWT tests for all seven roles, four tambons, fund types, explicit allow/deny/malformed overrides, inactive accounts, and cross-scope denials.

### P0 — Required before non-Admin fund-sensitive writes or evidence access
1. Approve an explicit fund-assignment model and effective-date behavior.
2. Define central fund and null `fund_id` handling; default deny for non-Admin until resolved.
3. Apply one parent-derived authorization predicate consistently to payment, document metadata, proof association, signed read, replacement, and quarantine.
4. Test cross-fund access even when two funds share the same tambon.
5. Verify audit atomicity and retained prior proof versions in a disposable Supabase environment.

### P1 — Privacy and workflow correctness
1. Implement minimized, audited application read DTO for Registrar.
2. Keep Executive/Auditor out of raw application payloads unless a separate minimized use case is approved.
3. Confirm member portal's verified identity, rate limiting, and minimal own-record response.
4. Verify role downgrade, scope removal, and account suspension take effect promptly.

### P2 — Acceptance and release
1. Compare repository migration state to the deployed Supabase catalog using an approved read-only process.
2. Run live disposable Supabase Auth/PostgREST/Storage/Edge Function integration tests.
3. Complete role-by-role walkthroughs using synthetic records.
4. Prepare a release packet with exact commits, tests, migration/rollback plan, and explicit approval gates.

## 6. Owner decisions still required

- Is Reviewer a separate role, or does it mean Auditor?
- Are Executive and Auditor both allowed global member/payment reads, and which columns are permitted?
- Can Treasurer be assigned to multiple funds within a tambon? Can a local Treasurer ever be assigned to a central fund?
- Should Collector be assigned to specific funds separately from tambon scope?
- How should historical payments be authorized after a staff fund assignment is removed?
- Are null-fund legacy payments invalid records or a supported category?
- Which Registrar workflow needs applicant data, and which fields are truly required?
- What member self-service actions are permitted beyond checking own eligibility/status?

## 7. Explicit non-authorization

This audit changes no application runtime, role assignment, SQL, schema, migration, RLS, Storage, Edge Function, Auth, secrets, or Production data. It performs no live Supabase query. It does not authorize Preview, Deploy, Merge, or any change to Production access. All findings must be checked against the deployed catalog before treating them as current Production behavior.
