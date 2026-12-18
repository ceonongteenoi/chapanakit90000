# V101.34 — Member Lifecycle and Cascade-Safe Deletion Remediation

## Status

Design and regression-contract only. This document does not change database behavior and does not authorize a migration or deployment.

## Verified source facts

The reviewed source contains the following parent-member cascade paths:

| Child table | FK / behavior | Historical significance |
|---|---|---|
| `v67_member_funds` | `member_id → v67_members.id ON DELETE CASCADE` | Membership in a particular fund and its status/join date |
| `v67_member_beneficiaries` | `member_id → v67_members.id ON DELETE CASCADE` | Beneficiary and relationship details |
| `v67_documents` | `member_id → v67_members.id ON DELETE CASCADE` | Member-related document metadata; storage object lifecycle also needs review |
| `v67_member_requests` | `member_id → v67_members.id ON DELETE CASCADE` | Member requests and their review outcomes |
| `v67_notification_outbox` | `recipient_member_id → v67_members.id ON DELETE CASCADE` | Notification delivery history addressed to the member |
| `v67_member_portal_credentials` | `member_id → v67_members.id ON DELETE CASCADE` | Portal credential and security lifecycle |
| `v67_member_portal_sessions` | `member_id → v67_members.id ON DELETE CASCADE` | Portal session/security history |

Other tables, including payments and claims, have member references without `ON DELETE CASCADE` in the reviewed core migration. Their constraints and retention requirements must remain intact; do not infer that they can be deleted or reassigned.

The core migration currently defines an Admin-only DELETE policy on `v67_members`. The reviewed Production policy audit also identifies DELETE policies on `v67_member_funds` (Admin and scoped Treasurer) and `v67_member_beneficiaries` (Admin). The Edge Function source now sets `deleteAllowed: false` for `member`, `member_fund`, and `beneficiary`, but that source-level guard does not revoke direct authenticated PostgREST table privileges or RLS DELETE policies and is not proof that the deployed Edge Function has changed.

The row-audit trigger inventory in the reviewed migration slice includes `v67_members`, but not `v67_member_funds` or `v67_member_beneficiaries`. PR #153's isolated PostgreSQL test reproduced the member-fund cascade gap: the parent DELETE is audited while the cascaded child relationship does not receive its own row-audit event. The entire reproduction is rolled back.

## Required target behavior

1. **No routine hard-delete of a member.** Replace routine deletion with a reversible lifecycle state (for example, inactive/ended/deceased as appropriate to the approved business vocabulary). Keep the canonical member identity and historical relationships.
2. **No routine hard-delete of a member-fund link.** Close/end the relationship with an effective date, actor, reason, and source command. Preserve the unique `(member_id, fund_id)` identity and historical link.
3. **Identity and relationship keys are immutable.** Ordinary updates must not change `member_id` or `fund_id`. Any approved transfer/correction must be a distinct audited command, not a generic UPDATE.
4. **Beneficiary history is retained.** Add an explicit end/replace/correct lifecycle; do not rely on a direct DELETE or cascade.
5. **Document and object retention is explicit.** A member lifecycle transition must not silently remove document metadata or storage objects. Define retention, legal hold, and authorized purge separately.
6. **Notification and portal security records are handled deliberately.** Disable/revoke credentials and sessions as part of a controlled lifecycle operation; preserve required security/audit evidence. Do not let a parent DELETE be the mechanism for revocation.
7. **Audit is atomic and attributable.** Audit events must be written in the same transaction as the lifecycle mutation. Actor identity comes from authenticated context, not caller-supplied actor IDs or freely settable metadata. A failed audit must roll back the business mutation.
8. **Direct API bypass is blocked.** Remove ordinary authenticated DELETE capability/policies for protected parent and relationship tables, and restrict UPDATE to allowed lifecycle columns. Test direct PostgREST behavior, not only the Edge Function allowlist.
9. **Admin remains operationally capable, not untraceable.** Admin may perform approved corrections and lifecycle actions with reason, actor, timestamps, audit, idempotency, and any required second-person approval. Admin authority must not erase historical evidence.
10. **Parent deletion is exceptional.** If legal/privacy erasure is ever required, implement a separately authorized, reviewed, evidence-preserving purge process with dependency inventory and explicit retention exceptions. Do not reuse the routine member DELETE path.

## Implementation sequence (not yet authorized)

1. Complete a catalog-level dependency inventory in a compatible isolated PostgreSQL environment, including all foreign keys, delete actions, triggers, grants, policies, storage references, and any views/functions that depend on member identity.
2. Inventory every writer: browser/PostgREST, Edge Functions, service-role jobs, import/replay scripts, and administrative tools. Confirm actor propagation and identify every direct DELETE/UPDATE route.
3. Agree the member status vocabulary, effective-date semantics, correction/transfer workflow, beneficiary lifecycle, and document-retention rules.
4. Design a minimal database migration that first blocks unsafe direct deletes and protected identity-field updates without breaking approved workflows. Do not assume changing the parent FK from CASCADE to RESTRICT alone is sufficient.
5. Add an atomic lifecycle command with authorization, tambon/fund scope, reason, idempotency, audit, and approval rules where required.
6. Test Admin, Registrar, Treasurer, and other roles across all four tambons; test direct PostgREST bypass, parent and child operations, FK behavior, audit rollback, retries, concurrent requests, and historical reads.
7. Only after review and explicit approval, apply the migration to the intended environment and deploy the matching Edge Function. Production remains untouched until separately approved.

## Acceptance tests required before enabling writes

- Authenticated direct DELETE of a member is denied for every ordinary role, including Admin.
- Authenticated direct DELETE of member-fund and beneficiary rows is denied for every ordinary role.
- Generic UPDATE cannot change member identity, fund identity, or relationship ownership.
- An approved end/close operation preserves the row and records status, effective date, actor, and reason.
- A failed audit trigger rolls back the lifecycle mutation.
- A retried idempotent command returns the original result without duplicate history.
- Parent member deletion cannot silently cascade away member-fund, beneficiary, document, request, notification, credential, or session history.
- Credential/session revocation is explicit and tested independently of member deletion.
- Required storage objects are not removed by an ordinary member lifecycle operation.
- Existing payment, claim, application, and receipt history remains readable and linked according to approved retention rules.

## Open policy decisions

- Exact member status values and which status is terminal.
- Whether an ended member can rejoin the same fund, and whether reactivation reuses the same relationship row.
- Who may request, approve, and execute identity corrections or member transfers.
- Whether any exceptional legal erasure process is required, and which records may be retained.
- Document/storage retention and legal-hold policy.
- Whether all member-fund relationship administration remains Admin-only for central funds, consistent with the current RLS scope contract.

## Safety boundary

No executable SQL migration, schema/RLS/grant/trigger change, Supabase project access, business-data write, Edge Function deployment, Vercel Preview, Production deployment, paid infrastructure, or merge is included in this PR. Keep this design separate until all policy decisions and tests are approved.


## Writer inventory completed for current Edge Function directory

A repository search of the three current Edge Function entry points found:

| Function | Client / write behavior | Member lifecycle implication |
|---|---|---|
| \`application-read\` | No direct \`insert\`, \`update\`, \`upsert\`, \`delete\`, or RPC write calls found in its current entry-point source | Read path only in the inspected file |
| \`v70-sync\` | Business-table INSERT/UPDATE/DELETE requests use \`userDb\` carrying the caller JWT. The separate \`v70_sync_operations\` ledger is written by the service-role client. | Generic delete branch exists, but \`member\`, \`member_fund\`, and \`beneficiary\` source contracts set \`deleteAllowed: false\`. This is source-only; direct PostgREST policy/grant paths remain. |
| \`member-portal\` | Uses a service-role client. Writes portal session rows (create/touch/revoke), portal credential rows (activate/update/upsert), portal event rows, and rate-limit RPCs. | It does not contain a direct DELETE of \`v67_members\`, \`v67_member_funds\`, or beneficiaries in the inspected entry-point source. Its service-role writes to credentials/sessions must be included in lifecycle revocation and retention tests. |

This inventory covers the three Edge Function entry-point files currently present under \`supabase/functions\`; it is not proof that no other privileged writer exists outside those entry points. Before migration, still inspect scheduled jobs, database functions/triggers, SQL scripts, import/replay tools, dashboard/admin tooling, and any external integrations.

The portal's service-role credential/session operations are a reason not to solve this by blindly revoking all service-role access or changing every child FK. The approved lifecycle command must coordinate session revocation and credential deactivation deliberately, while retaining required security events and portal audit evidence.

## Expanded FK and retention findings (V101.35 follow-up)

A second pass over the member-related migration source adds important distinctions to the original seven-row cascade inventory:

| Related table | Member reference behavior | Lifecycle consequence |
|---|---|---|
| `v67_profiles` | `member_id ON DELETE SET NULL` | Deleting a member detaches the profile from its member identity; preserve/reconcile the profile separately. |
| `v67_applications` | `applicant_member_id` has no delete action specified (default NO ACTION) | Application history blocks or constrains parent deletion; keep the historical applicant link. |
| `v67_payments` | `member_id` has no delete action specified | Financial history must remain linked; use correction/reversal, not deletion. |
| `v67_claims` | `member_id` has no delete action specified | Claim and benefit history must remain linked. |
| `v67_levy_items` | `member_id` has no delete action specified | Assessment/collection history must remain linked. |
| `v67_member_portal_events` | Nullable `member_id`, no cascade action | Portal security/audit events retain their member reference and can independently serve as historical evidence. |
| `v67_documents` | Metadata row cascades when member is deleted; Storage object is not a relational child FK | Database cascade can leave an unreferenced object in Storage. Do not assume object deletion or retention is coordinated by the FK. |

The seven cascade dependencies remain: `v67_member_funds`, `v67_member_beneficiaries`, `v67_documents`, `v67_member_requests`, `v67_notification_outbox`, `v67_member_portal_credentials`, and `v67_member_portal_sessions`. The credential and session FKs are defined in separate portal migrations, not the core migration.

### Required follow-up before implementation

- Treat `v67_member_portal_events` as retained security evidence; credential deactivation and session revocation must not delete event history.
- Design a document lifecycle that separately handles `v67_documents` metadata and Storage objects, including orphan detection, legal hold, and authorized purge. A member status change must not remove either.
- Preserve application, payment, claim, levy, and profile references; test both restrictive/default FK behavior and `SET NULL` behavior in the isolated database suite.
- Expand the runtime cascade test to all seven child tables, and separately prove that non-cascade historical tables remain intact and profile detachment is understood. Do not use a real project or real member records for these tests.

### Migration replay hazard

The repository also contains the historical migration `20261208030018_backup_and_reset_test_records_20261208.sql`, whose source includes DELETE statements against payments, levy rounds, claims, applications, and members. This is a migration-history hazard, not a routine lifecycle workflow. Never replay the full migration directory against an existing or production database without a separately reviewed, non-destructive migration plan and verified backup/restore procedure. The migration must remain explicitly classified as destructive in replay-safety documentation and tests.

