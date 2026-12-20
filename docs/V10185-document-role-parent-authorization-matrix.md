# V101.85 — Normalized document role × parent authorization matrix

Status: source-derived contract and regression tests only. This change does not implement or approve a policy correction.

## Evidence examined

- `supabase/migrations/20261129150434_v67_core_schema_and_rls.sql`
- `supabase/migrations/20261201023034_v70_scope_member_requests_and_document_uploads.sql`
- `supabase/migrations/20261216031204_v10115_approval_guard_admin_takeover_audit_v2.sql`

This matrix describes repository source, not a claim that every migration is applied in Production.

## Effective permission helper

The latest helper definition in V101.15 applies these rules:

1. An active Admin profile receives every permission key; permission overrides do not remove Admin's grant.
2. For other active profiles, a present override value of the literal string `true` or `false` takes precedence over the role default.
3. A present malformed override fails closed to false.
4. If no override key is present, the role's default permission list is used.
5. An inactive or missing profile returns no permission.

Role defaults relevant to document workflows:

| Role | Relevant default keys |
|---|---|
| Admin | All keys |
| Executive | `applications.read`, `claims.read`, `audit.read`; no `documents.read/create` default |
| Treasurer | `claims.read`, `expenses.create`, `funds.read`; no `documents.read/create` default |
| Registrar | `applications.read/create/update`, `documents.read/create`, `claims.create` |
| Collector | No document or claim read/create key |
| Auditor | `applications.read`, `claims.read`, `audit.read`; no `documents.read/create` default |
| Member | `member_portal.read`, `member_requests.create`; no document key |

Permission keys alone do not bypass a table's RLS expression. The document table policies below are decisive.

## Current normalized metadata RLS matrix

| Role | SELECT on `v67_documents` | INSERT on `v67_documents` | Parent scope currently enforced |
|---|---|---|---|
| Admin | All rows | Allowed | No parent tambon restriction in this policy |
| Executive | All rows | Denied | N/A |
| Auditor | All rows | Denied | No tambon restriction in this policy |
| Registrar | Not explicitly allowed by SELECT policy | Requires effective `documents.create` | Member, application, and claim parent must match profile tambon |
| Treasurer | Not explicitly allowed by SELECT policy | Either effective `expenses.create` OR `claims.read` | Member, application, and claim parent must match profile tambon |
| Collector | Not explicitly allowed | Denied | N/A |
| Member | Own member-parent rows only | Denied | `member_id = profile_member()` |
| Missing/inactive/other | Denied | Denied | N/A |

Important: Registrar's default `documents.read` and Treasurer's possible permission overrides do not independently grant metadata SELECT because the current SELECT policy does not call `v67_has_permission('documents.read')` and does not include those roles. Conversely, Executive and Auditor have broad metadata SELECT through explicit role checks, regardless of document permission defaults.

## Parent-type and category findings

The table has three possible parent columns: `member_id`, `application_id`, and `claim_id`. A check constraint requires exactly one to be non-null.

The current INSERT policy checks same-tambon parent existence for Registrar and Treasurer across all three parent types. It does not bind `document_type` to a particular parent type. In particular, the Treasurer's OR permission gate is shared by member-, application-, and claim-parent branches; it is not a category-specific authorization rule.

The current policy does not establish a complete fund-assignment check for Treasurer. A same-tambon check is not equivalent to verifying that the parent belongs to a fund assigned to that Treasurer.

## Decisions still required before changing RLS

1. Define the supported `document_type` catalogue and map each type to exactly which parent type(s) it may reference.
2. Define Treasurer create authority per document category and parent type. Do not infer that `expenses.create` or `claims.read` should authorize all three parent types.
3. Decide whether Registrar and Treasurer need metadata SELECT, and if so define the same parent and fund scope for metadata and object access.
4. Decide Auditor's intended scope: all tambons and funds, or an explicit audit assignment scope.
5. Define whether parent status/lifecycle affects upload, read, replacement, or deletion.
6. Preserve the separate legacy KV blob path `docs/b/<hash>`; do not assume it is normalized metadata.

## Required runtime verification before policy implementation

Use an approved disposable Supabase environment with synthetic users, records, and real JWTs:

- Every document type × allowed/denied parent type.
- Registrar same-tambon allow and cross-tambon deny for all parent types.
- Treasurer permission × document type × parent type × fund assignment.
- Metadata SELECT for Admin, Executive, Auditor, Registrar, Treasurer, Member, and inactive users.
- Member own-parent allow and other-member deny.
- Metadata-to-object path binding, path substitution, orphaned metadata, signed URL, upload, download, replacement, and delete attempts.
- Legacy KV read-only compatibility.
- Audit event behavior for exceptional Admin operations.

Static source tests are not proof of runtime RLS, JWT, PostgREST, or Storage enforcement.

## Safety boundary

No SQL migration, RLS policy, Storage policy, bucket setting, Edge Function, Auth setting, secret, Storage object, or Production data is changed by this audit. No Vercel Preview or deployment is requested. Keep any future policy implementation separate and gated on the decisions above.
