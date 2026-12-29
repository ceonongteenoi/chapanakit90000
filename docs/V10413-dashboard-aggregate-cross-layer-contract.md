# V104.13 — Dashboard Aggregate Cross-Layer Contract

**Status:** isolated contract-test candidate. No application entrypoint or live service changes.

This increment checks that the audited dashboard aggregate contract remains aligned across:

1. V104.10 canonical-schema SQL RPC `v10410_read_dashboard_aggregate`.
2. V104.11 caller-JWT Edge handler `dashboard-aggregate-v10411`.
3. V104.12 browser client and its request/response allowlists.

## Assertions

- SQL JSON keys are represented in the Edge and browser response allowlists.
- Tambon grouping keys and bounded non-negative integer counters match.
- Browser request keys map to the Edge request parser and the exact SQL RPC arguments.
- Edge endpoint and RPC names remain consistent.
- PII-bearing applicant fields are excluded from aggregate DTO allowlists.
- Caller JWT and public-key-only boundaries remain explicit; browser credentials are omitted and responses are no-store.

## Validation boundary

The tests are source-contract checks plus the existing V104.11 and V104.12 mocked unit suites. They do not exercise GoTrue, PostgREST, the deployed Edge Runtime, live RLS, Supabase secrets, or real records. The aggregate RPC migration remains a repository candidate only. No Supabase connection, migration execution against a hosted project, secret changes, application UI integration, merge to `main`, or deployment is performed.
