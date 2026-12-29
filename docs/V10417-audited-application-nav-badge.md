# V104.17 — Audited Application Navigation Badge

**Status:** isolated UI migration candidate; branch/PR only.

## Changed behavior

- The Applications navigation badge no longer counts local \`S.apps\`.
- After navigation renders, the badge obtains current caller JWT through the existing Supabase session refresh path and calls the V104.14 aggregate integration.
- The badge count is the canonical all-time \`submittedCount + underReviewCount\` for the actor's authorized scope.
- A zero count displays no badge.
- Missing session, unsupported role, access denial or network error produces no badge; it never falls back to a local count.
- Only the Applications navigation item is changed; other navigation badges are outside this increment.

## Validation

The V104.17 workflow checks the navigation source, audited adapter usage, caller-session path, no-local-fallback behavior and inline-script syntax. It also runs V104.16 and V104.15 source-contract regressions.

## Limitations

The V104.10 RPC and V104.11 Edge Function remain undeployed. The badge will remain absent until the audited service is separately deployed and integration-tested. No live Supabase connection, migration, Auth/RLS/Vault/secret change, real data access, main merge, or Preview/Production deployment.
