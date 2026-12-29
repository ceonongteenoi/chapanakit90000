# V104.08 — Dashboard and Search PII Consumer Audit

**Status:** historical source inventory and migration contract. V104.08 itself did not change runtime behavior; subsequent increments have migrated selected consumers. See follow-up status below.

## Confirmed browser-side consumers

The current V104.06/V104.07 integration head still hydrates the legacy state from `V67Adapter.load()`, including `v67_applications.applicant_data`. This increment traces the main dashboard and search consumers that must be migrated before the broad projection can be removed.

| Consumer | Source behavior | Data exposure / correctness concern | Target |
|---|---|---|---|
| Dashboard KPI | `V.dashboard()` derives pending/monthly/approved counts from `S.apps`. | Counts depend on a browser-hydrated full applicant collection; role/tambon scope is not enforced at an aggregate API boundary here. | Audited aggregate DTO with current authorization and tambon scope. |
| Dashboard channel chart | Builds channel totals from `S.apps[].channel`. | Same broad collection dependency. | Aggregate buckets from server; no applicant rows. |
| Dashboard latest applications | Sorts `S.apps` and renders applicant name/channel/status. | Pulls applicant names and row metadata from the full legacy collection. | Bounded audited list DTO; display only approved summary fields. |
| Executive center | Calculates per-tambon pending applications from `S.apps[].data.tambon`. | Uses applicant JSON to derive scope/grouping in browser. | Server-side grouped aggregate using canonical application tambon_id. |
| Application filter/search | `aFilter()` searches `no`, `who(x)`, `x.data.idc`, phone and tambon in browser. | Full ID and phone are searchable after broad data hydration; filtering occurs client-side. | Dedicated audited search endpoint with strict query bounds and minimal result DTO. |
| Global command palette | Searches application number, applicant name and `a.data.idc`; opens legacy drawer. | Another raw-data search route outside the new inbox. | Route application hits to audited inbox; server-side search only. |
| Global counters / self-test | System health and menu badges derive counts from `S.apps`. | Counts can be incomplete or overbroad relative to actor scope. | Separate aggregate counts endpoint; do not infer from a partial list. |
| Legacy detail and export | Drawer, decision, print/export and duplicate checks consume `S.apps[].data`. | These are not read-only summary consumers and may expose PII or mutate legacy state. | Dedicated audited detail, command, print/export and duplicate-check contracts. |

## Important distinction

The audited inbox route is isolated, but that does not make the dashboard, executive view, global search, legacy filters, drawer, print/export, or generic adapter safe. The source still contains multiple independent consumers of the old application model.

## Migration plan

1. Introduce an audited aggregate RPC/Edge contract returning only counts and grouped totals. Actor identity must come from the caller JWT; current active profile, effective permission overrides and tambon assignment must be checked server-side.
2. Add a browser aggregate client that accepts a current access-token callback, uses only the public anon/publishable key, bounds request/response bodies and has no browser storage dependency.
3. Migrate Dashboard KPI and channel chart to aggregate DTO. If API unavailable, show an explicit unavailable state; do not silently fall back to `S.apps`.
4. Migrate Executive Center per-tambon counts using canonical `v67_applications.tambon_id`, never applicant JSON.
5. Add a bounded audited application-search endpoint. The current V104.19–V104.23 candidate supports application-number prefix search only; applicant name/ID search remains deferred until an encrypted, purpose-limited lookup path is approved.
6. Route global command-palette application-number results to the audited inbox; local ID/phone/name search must remain disabled.
7. Migrate counters and badges to aggregate counts; ensure no count endpoint leaks individual records.
8. Keep legacy edit/decision/print/export/duplicate-check routes disabled in Production until each has its own audited contract.
9. Remove `applicant_data` from the generic adapter only after all consumers are migrated and parity/security tests prove no remaining dependency.

## Required tests

- Admin aggregate is bounded to authorized organization scope.
- Registrar aggregate/search is restricted to current assigned tambon and current effective `applications.read` permission.
- Registrar reassignment, permission revocation and inactive profile take effect immediately, including replay.
- Treasurer denied unless an explicit policy is defined; no implicit expansion from generic permissions.
- Query length, pagination, response size and returned fields are bounded.
- Dashboard/search do not fall back to `S.apps` when audited APIs fail.
- No full ID, phone, raw `applicant_data`, beneficiary details, documents or signatures appear in aggregate/search DTOs.
- Real Supabase Auth/PostgREST/Edge integration remains a separate gate from disposable PostgreSQL tests.

## Result

V104.08 maps the dashboard/search dependencies that block safe removal of raw applicant JSON. It deliberately does not patch these consumers yet: a safe migration requires a server-side aggregate/search contract first, rather than replacing the data source with a partial client list.


## Follow-up implementation status (2026-12-29)

Selected consumers have since been migrated in stacked, draft PR candidates:

| Increment | Change | Validation / boundary |
|---|---|---|
| V104.15 (#378) | Dashboard monthly KPI and by-tambon application counts use the audited aggregate adapter. Removed local latest-applicant rows and the channel chart pending canonical `source_channel`. | Source-contract and inline-script checks passed. |
| V104.16 (#379) | Executive Center application KPI/workload and tambon grouping use aggregate DTOs and canonical tambon IDs. | Source-contract and inline-script checks passed. |
| V104.17 (#380) | Applications navigation badge uses submitted + under-review aggregate counts; no local `S.apps` count. | Source-contract checks passed. |
| V104.18 (#381) | Removed local application number/name/national-ID search from the command palette. | Source-contract checks passed. |
| V104.19–V104.23 (#382–#386) | Added number-prefix-only audited SQL search, caller-JWT Edge handler, browser client, integration adapter and command-palette integration. Results contain application number/status only and open the audited Applications page. | V104.19 disposable PostgreSQL full migration replay and fixture passed; V104.20–V104.23 synthetic/mock suites passed. No hosted Supabase integration. |
| V104.24 (#387) | Added application-number prefix search to the audited inbox; result rows show only number/status/date and open details through audited review. | Synthetic DOM tests and V104.21–V104.23 regressions passed. |

All listed PRs remain branch/PR candidates and have not been merged into `main` or deployed. The V104.10/V104.11 aggregate and V104.19/V104.20 search services are not deployed to hosted Supabase; UI widgets therefore fail closed and show unavailable states until separate deployment approval.

### Remaining blockers

- V104.25 retired the legacy `aFilter()` local-record path and disabled the old queue/archive/table/statistics renderers and local CSV export actions. The active inbox uses audited list/review APIs and application-number prefix search.
- `V67Adapter.load()` still selects `v67_applications.applicant_data`; other readers such as legacy drawer, member portal, edit/decision, duplicate checks, undo, print/export and conversion still need individual migration or Production gating.
- Applicant-name and national-ID search are intentionally unavailable in the new command palette. Do not reintroduce them through local `S.apps`; a future lookup must use encrypted PII and versioned HMAC lookup tokens with explicit purpose/role authorization.
- The channel chart remains removed until normalized `source_channel` is backfilled and all application writers are updated.
- No main merge, hosted Supabase migration, Auth/RLS/Vault/secret change, or Preview/Production deployment has occurred.


V104.25 (#388) retires the dormant local archive/filter/export code paths. The legacy `aFilter()` returns no records; legacy queue/archive/table/statistics views show a disabled notice; bulk and full application CSV exports fail closed. This does not remove the broad `applicant_data` projection from `V67Adapter.load()` because other consumers still require separate migration or gating.
