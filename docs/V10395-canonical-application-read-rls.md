# V103.95 — Canonical application-read RLS contract

**Status:** disposable PostgreSQL integration fixture; candidate until CI passes.  
**Scope:** exercise the final production-shaped V67 application SELECT policy after replaying the complete migration chain.

## Test cases

Using synthetic Auth identities and four synthetic applications (one per canonical tambon), the fixture verifies:

- Admin can read all four tambons.
- Registrar can read only the currently assigned tambon.
- Registrar with explicit `applications.read=false` override sees no applications.
- Registrar assigned to a different tambon sees only that tambon's application.
- Executive and Auditor are explicitly verified to have `applications.read` in the generic permission matrix, but remain denied by the final application-table policy.
- Treasurer, inactive Registrar, and an unknown actor see no applications.

This preserves the final policy from `20261217074639_tighten_application_read_to_admin_and_scoped_registrar_20261217.sql`; it does not broaden Executive/Auditor access.

## Limits

This tests PostgreSQL RLS and the real migration-defined `auth.uid()`/profile/permission functions using the V103.94 compatibility shim. It is not a GoTrue/PostgREST JWT integration test and does not test the Edge Function network boundary or an audited application DTO.

All fixture identities and applications are synthetic and created only inside the disposable PostgreSQL database. No Production data, secrets, Auth users, RLS, Storage, Preview, or Production deployment are changed.

## CI result — 2026-12-28

- Full migration replay plus this RLS fixture: **success**, run [#52194489776](https://github.com/ceonongteenoi/chapanakit90000/actions/runs/52194489776).
- Existing curated PostgreSQL RLS regression: **success**, run [#52194489792](https://github.com/ceonongteenoi/chapanakit90000/actions/runs/52194489792).
- The fixture executed all synthetic actor cases against the final migration-defined V67 policy; all assertions passed.

This confirms the current PostgreSQL RLS contract for the synthetic fixture. It does not prove Supabase Auth/PostgREST integration or Edge Function authorization.
