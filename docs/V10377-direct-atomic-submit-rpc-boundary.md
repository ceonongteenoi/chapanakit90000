# V103.77 — Direct atomic submit RPC boundary

## Change

The low-level `public.v67_submit_application_atomic(...)` function is an implementation detail called by `public.v67_submit_application_by_legacy_keys(...)`. The migration revokes direct execution from `PUBLIC`, `anon`, `authenticated`, and `service_role`.

The canonical legacy-key wrapper remains executable by `authenticated`. It is SECURITY DEFINER, so its database owner retains the implicit privilege needed to call the internal atomic function. The wrapper continues to evaluate the caller identity through `auth.uid()` and its existing Admin/Registrar permission checks.

## Verification

The disposable PostgreSQL runtime test asserts:
- authenticated cannot execute the low-level function directly;
- authenticated can execute the canonical wrapper;
- a direct call fails at PostgreSQL's EXECUTE privilege boundary;
- the canonical wrapper still creates exactly one synthetic application after the revocation.

## Scope and limitations

This closes one unnecessary direct RPC entry point; it does not solve the applicant PII issue. The existing wrapper still accepts plaintext national ID in applicant JSON and the current application-submit Edge Function still calls that wrapper. V103.73 signed envelopes and V103.70/V103.71 PII cryptography are not integrated into the live submission path.

This is a migration and disposable-CI candidate only. It has not been applied to Supabase Production. No secrets, Auth, RLS, Storage, Edge Functions, data, Vercel Preview, or Production deployments are changed.
