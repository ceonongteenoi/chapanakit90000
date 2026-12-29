# V104.15 — Dashboard Aggregate KPI UI

**Status:** isolated UI migration candidate; branch/PR only.

## Changed behavior

- The Dashboard's application-month KPI now loads through the V104.14 aggregate integration adapter.
- The application-by-tambon panel now uses aggregate counts from the audited API.
- Applicant-level latest-application rows and local application-count alerts were removed from the Dashboard.
- The Dashboard no longer derives application metrics or channel charts from \`S.apps\`.
- On loading, access denial or API failure, the UI displays an unavailable state; it never substitutes local cached applicant data.
- Individual application details remain accessible through the audited Applications page, not through Dashboard rows.

## Data contract

The monthly count uses the V104.10 aggregate's \`created_at\` half-open month window in \`Asia/Bangkok\`. The supporting counts are canonical submitted, under-review and approved totals. The by-tambon panel uses canonical \`tambon_id\` groupings and includes unassigned count separately.

The channel chart is intentionally removed because there is no canonical normalized \`source_channel\` field/backfill across all application writers yet. It must not be inferred from \`applicant_data.channel\`.

## Validation

The V104.15 source-contract workflow checks that the Dashboard view contains no applicant-level application state access, invokes only the V104.14 audited aggregate integration, fails closed without local fallback, and has syntactically valid inline scripts. It also runs the V104.14 adapter and V104.12 browser-client synthetic suites.

## Not included / release gates

- Executive Center still has a separate legacy consumer and is not migrated by this PR.
- Global navigation badges, search, member portal, exports, undo, editing, decisions, conversion and legacy readers still require separate migration/gating.
- The V104.10 RPC and V104.11 Edge Function are not deployed to Supabase. This UI will show an unavailable state until the endpoint is correctly deployed and integration-tested under separate approval.
- No live Supabase connection, migration, Auth/RLS/Vault/secret changes, production data, main merge, or Preview/Production deployment.
