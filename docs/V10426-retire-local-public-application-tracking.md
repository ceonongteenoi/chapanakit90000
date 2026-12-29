# V104.26 — Retire Local Public Application Tracking

**Status:** branch/PR candidate; no hosted service or database changes.

## Changes

- Removed the dormant \`F.trackApp\` handler that searched browser-resident \`S.apps\` by application number plus the last four national-ID digits.
- Replaced the legacy \`A.fillTrack\` action with a fail-closed notice; it no longer reads or fills tracking form fields.
- Removed automatic population of the public login page's tracking demo with a pending application's number and ID suffix.
- Kept the existing V63 public-login lock that removes the legacy tracking form.
- Preserved the V104.24 audited inbox search and V104.25 legacy archive/export retirement.

## Security rationale

A public tracking flow must not authenticate against a broad local browser projection containing applicant data. The old handler was dormant in the current public-login route, but retaining it created a latent reactivation path that could expose application status and personal data without a server-side authorization boundary.

## Validation

Synthetic source-contract tests assert that the local ID-suffix lookup, legacy form autofill and tracking handler are absent, while the existing public-login lock and audited inbox remain present. Inline scripts are syntax-checked. V104.25, V104.24 and V104.23 regression suites are included.

## Remaining blockers

- A replacement public tracking service needs a dedicated server-side verification design, rate limiting, generic failure responses, audit/abuse monitoring, and a narrowly minimized response. Do not reuse the staff application review DTO or expose full applicant data.
- \`V67Adapter.load()\` still selects \`applicant_data\` for legacy internal consumers. This increment does not remove that projection.
- No hosted Supabase integration, migration, Auth/RLS/Vault/secrets changes, real data, main merge, Preview or Production deployment.
