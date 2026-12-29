# V104.08 — Dashboard and Search PII Consumer Audit

**Status:** source inventory and migration contract only; no dashboard/search runtime behavior changed.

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
5. Add a bounded audited application-search endpoint. Return only application ID, number, status, submitted date and approved display name/masked ID if purpose and role permit.
6. Route global command-palette application results to the audited inbox; remove local ID/phone search.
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
