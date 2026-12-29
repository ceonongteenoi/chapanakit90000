# V104.16 — Executive Center Aggregate Tambon UI

**Status:** isolated UI migration candidate; branch/PR only.

## Changed behavior

- Executive Center application-month KPI reads through the V104.14 audited aggregate integration.
- The pending-application workload is based on canonical \`submittedCount + underReviewCount\`, with the two statuses displayed separately.
- A new application-by-tambon table is populated from aggregate \`byTambon\` rows, which are grouped by canonical \`tambon_id\` in the RPC.
- The Executive Center no longer reads \`S.apps\` or \`applicant_data\` to calculate application counts or infer tambon.
- On missing session, access denial or API failure, the application widgets show an unavailable state; no local fallback is used.

## Scope boundaries

Other Executive Center metrics for membership, finance and claims remain unchanged and still use their existing sources. This increment only migrates application metrics. The application workload represents submitted and under-review states separately; it does not reinterpret legacy returned/draft states as canonical submitted items.

## Validation

The V104.16 workflow checks the Executive Center source for removal of applicant-level reads, use of the V104.14 adapter, aggregate-only fields, fail-closed behavior, and inline-script syntax. It also runs V104.15 and V104.14 regression suites.

## Release gates

The V104.10 SQL RPC and V104.11 Edge Function remain undeployed candidates. No real Supabase integration has been performed. The Executive Center will show an unavailable state until the aggregate endpoint is deployed and tested under separate approval.

No live Supabase connection, migration, Auth/RLS/Vault/secret change, real data access, merge to \`main\`, or Preview/Production deployment.
