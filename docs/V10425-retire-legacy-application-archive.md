# V104.25 — Retire Legacy Local Application Archive

**Status:** branch/PR candidate; no database or hosted service changes.

## Changes

- The old \`aFilter()\` now returns no local application records and no longer reads \`S.apps\`, applicant names, ID-card numbers, phone numbers or applicant tambon fields.
- Legacy queue, archive, table and statistics renderers return a disabled-state notice instead of reading local applicant records.
- Legacy bulk and full application export actions fail closed and do not call the old CSV export helper.
- The current Applications route remains the audited read-only inbox with caller-JWT list/review and application-number prefix search.
- Existing legacy decision/edit/print/document workflows are not silently re-enabled by this increment.

## Why

The legacy archive implementation depended on the broad local \`S.apps[].data\` projection, which includes personal data. The current route has already been replaced by the audited inbox; this increment removes dormant local archive/filter/export entry points so accidental reactivation cannot expose stale local records.

## Validation

Source-contract tests verify local filter/view/export retirement, audited route preservation and inline-script syntax. V104.24 inbox-search and V104.23 palette-search suites run as regressions.

## Remaining blockers

- \`V67Adapter.load()\` still projects \`applicant_data\` for other legacy consumers. Do not remove that projection until every reader, undo/history, member conversion, print/export and document workflow has been migrated or gated.
- Legacy detail, edit, decision, member portal, duplicate check and document consumers still need a separate audited API migration or explicit gate.
- V104.19/V104.20 search services and review services are not deployed to hosted Supabase.
- No live Supabase, migration, Auth/RLS/Vault/secret changes, real data, main merge, Preview or Production deployment.
