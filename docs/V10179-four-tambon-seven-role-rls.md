# V101.79 — Four-tambon, seven-role application RLS regression coverage

Status: disposable PostgreSQL runtime test expansion only. No Production policy, application code, Supabase schema, grant, Auth, or deployed Edge Function changes.

## Coverage added

The PostgreSQL RLS smoke fixture creates synthetic application and member rows for all four configured tambons:

- BAN_LAO — บ้านเหล่า
- NONG_BUA — หนองบัว
- PA_FAEK — ป่าแฝก
- DON_TAN — ดอนตาล

The role fixtures cover all seven roles defined by the core schema: Admin, Executive, Treasurer, Registrar, Collector, Auditor, and Member.

Application-read assertions verify:
- Admin can read all four synthetic applications.
- Registrar assigned to each of the four tambons can read exactly its own application.
- Executive, Auditor, Collector, and Member have no direct application-row access under the current application-read policy.
- Existing inactive-Registrar fail-closed assertion remains.

## Scope and limitations

All rows and identities are synthetic and run only inside the disposable PostgreSQL CI service. The SQL smoke test uses the repository Auth compatibility shim and a test JWT-claim setting; it is not a live Supabase JWT integration test and does not establish deployed Edge Function behavior.

No Production data is read or changed. No migration, RLS policy, grant, function, trigger, Auth setting, Storage setting, frontend code, Preview, Merge, or Deploy is included.
