# V104.18 — Remove Local Application Search from Command Palette

**Status:** isolated privacy hardening candidate; branch/PR only.

## Changed behavior

- Removes command-palette search over local \`S.apps\` application numbers, applicant names and national-ID values.
- Removes the shortcut that opened the legacy applicant drawer from local search results.
- Retains the static navigation action to open the Applications page, where the audited inbox is the intended entry point.
- Member and claim search behavior is unchanged.

## Deferred functionality

Application search by application number or applicant name is intentionally unavailable in the command palette until a bounded, audited server-side search RPC, caller-JWT Edge handler, browser client and UI integration are implemented. Do not restore local applicant JSON search as a fallback.

## Validation

The V104.18 workflow checks that the palette has no local application/ID search or legacy drawer action, preserves safe Applications navigation, preserves member/claim search and keeps inline scripts syntactically valid. It also runs V104.17 and V104.16 regression suites.

No Supabase connection, live migration, Auth/RLS/Vault/secrets, real data, main merge, or Preview/Production deployment.
