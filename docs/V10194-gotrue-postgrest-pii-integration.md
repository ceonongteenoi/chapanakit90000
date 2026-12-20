# V101.94 — GoTrue-issued JWT through disposable PostgREST

## Scope

This change adds a disposable Supabase GoTrue Auth service beside PostgreSQL and PostgREST in CI. The test creates synthetic users through GoTrue signup, uses the returned access tokens unchanged, and sends them to PostgREST's narrow PII-read RPC.

## Covered

- GoTrue creates eleven synthetic users spanning seven role labels and four synthetic tambons, then issues access tokens.
- JWT subject, role, and audience claims are checked against the returned GoTrue user.
- PostgREST validates the GoTrue-issued token using the same disposable HMAC secret.
- Same-tambon Registrar and Admin are allowed; Registrar in each of the other three synthetic tambons is denied. Permission override behavior is checked against the production `private.v67_has_permission(text)` semantics.
- Registrar with no override inherits the production role default; explicit `false` and malformed overrides fail closed. Admin remains authorized even with an explicit `false` override, matching the production helper's unconditional Admin grant. Executive, Treasurer, Collector, Auditor, Member, and inactive Registrar are denied application PII access even when the fixture supplies an explicit `applications.read=true` override.
- Tampered signatures are rejected.
- The DTO exposes only an allowlisted application identifier, application number, and last four ID-card digits; the test fixture uses a formatted ID-card value to verify punctuation is removed before taking the final four digits.
- Authenticated users cannot directly SELECT the application table.
- A failed audit append aborts the RPC and leaves no audit row.
- Five concurrent authorized reads succeed; CI checks the resulting audit count, serialized hash-chain continuity, and recomputes each event hash using the same V67 version-2 field order (`prev_hash|event_at|actor_id|actor_role|action|table|entity_id|sorted changed_fields`) used by the Production row-audit trigger. The PII event uses fixed, sorted field-group labels and contains no applicant values.

## Limitations

- GoTrue, PostgreSQL, PostgREST, keys, users, roles, and data are disposable CI fixtures.
- The test uses GoTrue's local HMAC signing configuration and a disposable fixture that mirrors the V67 version-2 audit hash serialization. It does not prove the live Supabase project's JWT algorithm, signing-key/JWKS rotation, issuer configuration, grants, RLS policies, or production schema.
- All seven application role labels and four synthetic tambons are exercised for this narrow application-PII RPC only. This is not a complete resource-by-resource role matrix for the production application.
- This is not a Production migration, frontend integration, or authorization to enable PII review.

## Release gate

Keep the Production PII review endpoint disabled. Before live implementation, verify the actual Supabase Auth signing mode and PostgREST configuration, then reproduce the exact role/policy/grant boundary in an isolated Supabase project or branch. Add the remaining production role matrix, four-tambon scope checks, and direct RPC/table denial tests. No Production writes, migrations, or frontend wiring are authorized by this test.
