# V99 live document authorization review

Review date: 2026-12-12
Target: connected Supabase project catalog for `public.v67_documents` and `storage.objects`
Branch: `v99-neon-phase1-preview`
Method: read-only catalog query via `pg_class`, `pg_policies`, and `information_schema.role_table_grants`.
Scope: policy definitions, RLS flags, and table grants only. No business rows, object names, document paths, tokens, or member data were read.

## Verified catalog facts

- RLS is enabled on both `public.v67_documents` and `storage.objects`.
- `FORCE ROW LEVEL SECURITY` is false on both tables.
- `authenticated` has SELECT, INSERT, UPDATE, and DELETE table privileges on `public.v67_documents`; row access is additionally governed by RLS.
- `anon` and `authenticated` have SELECT, INSERT, UPDATE, and DELETE table privileges on `storage.objects`; row access is additionally governed by RLS.
- The live catalog contains three document-row policies: SELECT, INSERT, and DELETE. No UPDATE policy was returned for `v67_documents`.
- The live catalog contains four `docs` Storage policies: SELECT, INSERT, UPDATE, and DELETE.

## Confirmed document-row SELECT policy behavior

The live `v67_documents_read` policy allows:
- direct role branch for admin, executive, and auditor;
- a member's own document when `member_id` matches the active profile member;
- registrar, treasurer, and collector when at least one linked member/application/claim parent is in the profile's tambon.

The staff role branches do not call `private.v67_has_permission('documents.read')`. Therefore an explicit per-profile `documents.read=false` override is not enforced by these branches. This is a confirmed policy-definition gap, not a runtime impersonation test.

The live document INSERT policy permits:
- admin;
- registrar with `documents.create` and a related same-tambon parent;
- treasurer when `expenses.create` OR `claims.read` is granted and a related same-tambon parent exists.

The live document DELETE policy permits admin only.

## Confirmed Storage policy behavior

- `docs_read` allows authenticated users with app roles admin, treasurer, registrar, or auditor to SELECT any object in bucket `docs`. The expression does not require a corresponding visible `v67_documents` row and does not check tambon or member ownership.
- `docs_insert` allows admin, treasurer, and registrar to INSERT in bucket `docs`.
- `docs_update` allows admin, treasurer, and registrar to UPDATE objects in bucket `docs`.
- `docs_delete` allows admin only.
- The SELECT policy is broader than the document-row policy and uses the separate `app_role()` role source.

## Risk and priority

| Priority | Finding | Why it matters |
|---|---|---|
| Critical for rollout | Bucket-wide `docs_read` | Storage reads are not tied to document-row RLS, tambon scope, or member ownership. |
| High | `documents.read` override bypass in document SELECT | Per-user explicit deny does not apply to the three staff role branches. |
| High | Role-source mismatch | Document rows use active `v67_profiles`; Storage uses `app_role()` based on Auth app metadata. The two sources can disagree. |
| Medium | Storage table privileges include anon | RLS currently constrains access, but verify every policy remains explicitly scoped to authenticated users and no permissive anon policy is introduced. |
| Medium | No document UPDATE policy | Authenticated has table UPDATE privilege, but RLS currently supplies no UPDATE policy; updates may affect zero rows. Confirm whether document metadata is intended to be immutable or updateable. |

## Recommended staged remediation design — not applied

1. Define a single approved permission matrix for each role, tambon, parent-record type, inactive profile, and explicit permission override.
2. Amend the document-row SELECT policy so every staff branch uses the active-profile helper and the approved `documents.read` rule. Preserve the member-own-document branch only for an active profile with a verified member link.
3. Separate Storage upload/update/delete policy design from download authorization. Do not broaden writes while tightening reads.
4. Move every supported download path to the caller-JWT document access function. It must first read the document row under caller RLS, then sign only the DB-authorized `docs` path.
5. Keep legacy KV-token downloads working during a controlled compatibility period. Do not cut over until each legacy object has a verified one-to-one document mapping and parent record.
6. Only after frontend and legacy flows are verified, replace bucket-wide Storage SELECT with a narrow policy that prevents direct object reads. Validate how signed URLs are served and cached before removing the old policy.
7. Test in an isolated Staging project using synthetic users and objects. Cover all seven roles, same/other tambon, own/other member, inactive profiles, explicit allow/deny, missing mapping, missing row, and upload/update/delete separation.
8. Run Supabase security advisors after any approved policy change and record the actual runtime test evidence.

## Separate Auth advisory

The connected project's Supabase Security Advisor reports `auth_leaked_password_protection` as WARN: leaked-password protection is disabled. This is an Auth configuration recommendation, not an RLS finding. Review the Auth password-security setting separately; do not change it as part of this document-policy work without approval.

## Safety and verification boundary

- This review executed only a SELECT catalog query.
- No RLS or Storage policy was changed.
- No table grants, rows, Auth settings, Storage objects, Edge Functions, or Production deployments were changed.
- These findings establish the live policy definitions, not end-to-end runtime authorization. Staging tests with synthetic identities remain required.
