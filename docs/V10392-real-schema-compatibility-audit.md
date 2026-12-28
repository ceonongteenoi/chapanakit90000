# V103.92 — Real-schema compatibility audit for application read APIs

**Status:** read-only repository audit; no migration, live database access, secret access, deployment, merge, or data mutation.

## Scope and evidence inspected

Compared the V103.88 review DTO and V103.89 list DTO disposable PostgreSQL fixtures with the repository's current schema/migration sources:

- `supabase/migrations/20261129150434_v67_core_schema_and_rls.sql`
- `supabase/migrations/20261224100000_v10368_atomic_application_submit.sql`
- `supabase/migrations/20261224120000_v10369_application_submit_api.sql`
- `tests/postgres/v10388-audited-application-review-dto.sql`
- `tests/postgres/v10389-audited-application-list-dto.sql`

This is a source-level compatibility review, not proof of the live Supabase schema state. Later migrations may alter columns and constraints; the exact migration chain must be replayed in disposable PostgreSQL before any production proposal.

## Confirmed canonical schema facts

### Profiles and authorization

The core schema defines `public.v67_profiles` with:

- `user_id`, `app_role`, `tambon_id`, `permission_overrides`, `is_active`
- No `applications_read` column in the core migration.

The canonical permission helper is `private.v67_has_permission(text)`. Its built-in permission key is `applications.read`; Admin is granted by role defaults, and Registrar is granted by role defaults unless a permission override explicitly changes the key. The fixture's `applications_read` boolean is therefore not schema-compatible and must not be copied into a production migration.

### Applications

The core schema defines `public.v67_applications` with:

- `id`, `application_no`, `applicant_member_id`, `applicant_data`, `tambon_id`
- `status`, `submitted_at`, `decided_at`, `decision_note`
- `created_by`, `updated_by`, `created_at`, `updated_at`

The core table does not define `applicant_id_last4` or `fund_ids` columns.

### Application-to-fund relationship

V103.68/V103.69 write selected fund links to `public.v67_application_funds(application_id, fund_id, source_fund_key)`. Read DTOs must derive fund summaries/counts from this canonical relation (with an explicit status/visibility policy), not assume an array column on the application row.

### PII shape

V103.69 currently constructs `applicant_data` by retaining the submitted JSON object and writing the normalized national-ID value into `applicant_data.idc`. This is a confirmed plaintext-at-rest blocker in that migration path. A read DTO that masks the ID at response time does not remediate plaintext storage or other raw JSON readers.

## Incompatibilities in current fixtures

| Fixture assumption | Actual schema evidence | Required correction |
|---|---|---|
| `profiles.applications_read` | `profiles.permission_overrides` + `private.v67_has_permission('applications.read')` | Authorize via canonical helper and current active profile. Do not add a duplicate boolean permission column. |
| `v10381_fixture.applications` | `public.v67_applications` | Build candidate RPC against the actual public table and its existing constraints. |
| `applications.applicant_id_last4` | Not present in core application table | Derive only from a verified encrypted PII envelope or an explicitly persisted masked field after a reviewed migration; never trust a caller-supplied value. |
| `applications.fund_ids` | Not present; normalized `v67_application_funds` relation is used by submit | Aggregate/count from `v67_application_funds` and join `v67_funds` as needed. |
| Fixture's simplified role/tambon model | Canonical helpers and RLS policies already exist | Use `auth.uid()`, active `v67_profiles`, `private.v67_profile_role()`, `private.v67_profile_tambon()`, and `private.v67_has_permission()`; do not bypass existing role/override semantics. |
| Fixture audit table only | Core schema has `v67_audit_events`; dedicated restricted audit design still needs explicit decision | Specify immutable audit semantics, grants, request idempotency, and denial logging without exposing raw applicant payload. |

## Additional security and correctness issues to resolve

1. **Role semantics:** Current V103.88/V103.89 fixtures only model Admin/Registrar and a separate boolean. The real policy/helper grants `applications.read` to Executive and Auditor as well. Product policy must explicitly decide whether those roles may see list summaries, full review details, or neither. Do not silently broaden access.
2. **Permission overrides:** A false override can remove the built-in Registrar permission. The real RPC must honor the helper, not hard-code role-only permission checks.
3. **Tambon scope:** Registrar is scoped to the profile's current tambon. Admin/Executive/Auditor behavior must be consistent with approved role policy. Treasurer must remain denied for application reads unless requirements are explicitly changed.
4. **Audit replay:** Every request, including idempotent replay, must re-check current active profile, permission, and tambon scope before returning any DTO. Request-ID reuse with a different application or purpose must conflict.
5. **PII minimization:** Review fields currently include phone, full address, spouse, DOB and beneficiary contact/address. Each field needs a documented role/purpose justification and must not be returned to list views by default.
6. **Beneficiary identity:** Do not derive beneficiary ID last-four from legacy plaintext JSON as a long-term design. A separately encrypted, access-controlled path is required before revealing any beneficiary identity.
7. **Existing readers and browser persistence:** Replacing a single RPC is insufficient. Audit every direct `applicant_data` reader, frontend state cache, localStorage, undo history, export, backup and log path before changing the storage format.
8. **Migration replay:** The actual migration chain must be replayed from an empty disposable database and against a representative pre-existing schema snapshot. Confirm function ownership, SECURITY DEFINER search_path, grants, RLS, indexes, constraints and rollback behavior.

## Recommended next implementation sequence

1. Freeze V103.88/V103.89 as fixtures only; do not deploy their current SQL.
2. Produce a schema inventory from the complete migration chain and verify `v67_application_funds`, fund eligibility columns and all later profile/application alterations.
3. Design one canonical authorization helper contract for list and review, using existing permission helpers and explicit role policy.
4. Design summary DTO using only application columns plus normalized fund links; no raw applicant JSON and no list-level PII.
5. Design on-demand detail DTO after the encrypted PII storage/reveal path is integrated; re-authorize on every request and audit every allow/deny.
6. Add disposable PostgreSQL tests that apply the real migration chain, not fixture look-alikes, then add real Supabase Auth/PostgREST integration tests.
7. Only after review and explicit approval, propose a production migration. No deployment is authorized by this audit.

## Release decision

**Not ready for migration or deployment.** The fixtures demonstrate useful security intent but their current schema assumptions differ materially from the canonical schema. The immediate blockers are permission-model mismatch, application-fund relationship mismatch, missing masked-ID field assumptions, plaintext applicant identity in V103.69, and incomplete role/field minimization decisions.
