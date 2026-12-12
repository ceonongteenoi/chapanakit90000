# V99 role and data-access matrix

**Snapshot date:** 2026-12-12  
**Source:** read-only inspection of the active Production database function `private.v67_has_permission(text)` and the current `v67` RLS policies. This document records observed policy behavior; it does not change Production.

## How permission resolution works

1. The caller must have an active row in `public.v67_profiles`.
2. If `permission_overrides` contains the requested key and its value is a boolean, that value replaces the role default. An explicit `false` is a deny; an explicit `true` is a grant.
3. Otherwise the role default below applies.
4. Permission checks do not replace row-level security. RLS still limits which rows a permitted user can read or change.

## Base role permissions

| สิทธิ์ | ผู้ดูแลระบบ | ผู้บริหาร | เหรัญญิก | นายทะเบียน | เจ้าหน้าที่จัดเก็บเงิน | ผู้ตรวจสอบ | สมาชิก |
|---|---:|---:|---:|---:|---:|---:|---:|
| dashboard.read | Yes | Yes | Yes | Yes | Yes | Yes | No |
| members.read | Yes | Yes | Yes | Yes | Yes | Yes | No |
| members.create | Yes | No | No | Yes | No | No | No |
| members.update | Yes | No | No | Yes | No | No | No |
| applications.read | Yes | Yes | No | Yes | No | Yes | No |
| applications.create | Yes | No | No | Yes | No | No | No |
| applications.update | Yes | No | No | Yes | No | No | No |
| payments.read | Yes | No | Yes | No | Yes | Yes | No |
| payments.create | Yes | No | Yes | No | Yes | No | No |
| payments.update | Yes | No | Yes | No | No | No | No |
| claims.read | Yes | Yes | Yes | No | No | Yes | No |
| claims.create | Yes | No | No | Yes | No | No | No |
| expenses.read | Yes | No | Yes | No | No | Yes | No |
| expenses.create | Yes | No | Yes | No | No | No | No |
| expenses.update | Yes | No | Yes | No | No | No | No |
| funds.read | Yes | No | Yes | No | No | Yes | No |
| reports.read | Yes | Yes | Yes | Yes | Yes | Yes | No |
| audit.read | Yes | Yes | No | No | No | Yes | No |
| approvals.decide | Yes | Yes | No | No | No | No | No |
| approvals.read | Yes | No | Yes | No | No | No | No |
| documents.read | Yes | No | No | Yes | No | No | No |
| documents.create | Yes | No | No | Yes | No | No | No |
| member_portal.read | Yes | No | No | No | No | No | Yes |
| member_requests.create | Yes | No | No | No | No | No | Yes |

**Note:** ฟังก์ชันฐานข้อมูลของผู้ดูแลระบบ (`admin`) คืนค่า `true` for any permission key unless that key has an explicit boolean override. The table shows named permissions observed in the role function, not an exhaustive list of possible future keys.

## Important finding: RLS role bypasses and per-account deny overrides

A read-only inspection of the active Production definitions on 2026-12-12 found that the permission helper itself honors boolean overrides, but several table policies grant access directly by role without calling that helper for the role branch. Therefore the statement “an explicit false override denies the permission everywhere” is **not currently true for every table**.

| Table | Policy behavior observed | Impact |
|---|---|---|
| `v67_applications` SELECT | `admin`, `executive`, and `auditor` are accepted by a direct role branch; the permission helper is used only for other permitted readers | `applications.read=false` does not deny SELECT to those three roles |
| `v67_funds` SELECT | `admin`, `executive`, and `auditor` are accepted directly; treasurer access checks `funds.read` and same-tambon/non-central scope | `funds.read=false` does not deny SELECT to those three roles |
| `v67_member_funds` SELECT | `admin`, `executive`, and `auditor` are accepted directly; own-member and scoped treasurer branches are separate | A per-account permission deny does not revoke the direct role branch |
| `v67_profiles` SELECT | Own profile, `admin`, and `executive` are accepted directly | There is no per-account read permission check on the direct role branch |
| `v67_members` SELECT | The permission helper is required for the staff branch; own-member relationship is separate | Staff `members.read=false` is honored for the staff branch |

The profile helper functions `v67_profile_role()`, `v67_profile_tambon()`, and `v67_profile_member()` all require `is_active=true`, so inactive profiles resolve to no role/scope/member identity in these RLS expressions. The filtered application-read Edge Function also separately rejects inactive profiles.

**Required remediation before relying on per-account deny controls:** review and revise the affected RLS policies in an isolated Supabase staging project so staff role branches also require the corresponding `v67_has_permission(...)` check. Preserve the current same-tambon, own-member, and non-central-fund restrictions. Do not apply a policy migration to Production until the revised policy has passed role-by-role tests using synthetic accounts.

## Sensitive fields in application reads

| Field | Default visibility | Per-account override |
|---|---|---|
| เลขบัตรประชาชนผู้สมัคร/ผู้รับผลประโยชน์ | ผู้ดูแลระบบและนายทะเบียน | `applications.idcard.read` |
| คำตอบด้านสุขภาพ | ผู้ดูแลระบบเท่านั้น | `applications.health.read` |

The filtered read Edge Function checks the authenticated user's active profile and applies these field-level rules after row access is authorized through RLS. Health permission is independent of the ordinary application-read permission. An explicit boolean override takes precedence over the default.

## Observed row-level scope

- `v67_applications`: ผู้ดูแลระบบ ผู้บริหาร และผู้ตรวจสอบ อ่านข้อมูลข้ามตำบลได้ตามนโยบายปัจจุบัน ส่วนผู้มีสิทธิ์อ่านใบสมัครรายอื่นถูกจำกัดตามตำบลในโปรไฟล์ นโยบายเพิ่ม/แก้ไขต้องมีสิทธิ์ใบสมัครที่เกี่ยวข้อง และจำกัดเจ้าหน้าที่ที่ไม่ใช่ผู้ดูแลระบบให้อยู่ในตำบลของตน
- `v67_members`: ผู้ดูแลระบบ ผู้บริหาร และผู้ตรวจสอบ อ่านข้อมูลข้ามตำบลได้ ส่วนเจ้าหน้าที่อื่นถูกจำกัดตามตำบล โดยมีช่องทางอ่านข้อมูลสมาชิกของตนเองแยกต่างหาก การลบทำได้เฉพาะผู้ดูแลระบบ
- `v67_funds`: ผู้ดูแลระบบ ผู้บริหาร และผู้ตรวจสอบ อ่านข้อมูลข้ามตำบลได้ เหรัญญิกอ่านได้เฉพาะกองทุนที่ไม่ใช่กองทุนส่วนกลางในตำบลเดียวกัน การเขียนทำได้โดยผู้ดูแลระบบหรือเหรัญญิกในตำบลเดียวกันสำหรับกองทุนที่ไม่ใช่ส่วนกลาง
- `v67_member_funds`: ผู้ดูแลระบบ ผู้บริหาร และผู้ตรวจสอบ อ่านข้อมูลข้ามตำบลได้ ส่วนช่องทางอ่านความสัมพันธ์ของสมาชิกเองและเหรัญญิกในตำบลเดียวกันมีข้อจำกัดแยกกัน การเขียนทำได้โดยผู้ดูแลระบบหรือเหรัญญิกในตำบลเดียวกันตามนโยบายปัจจุบัน
- `v67_profiles`: ผู้ใช้สามารถอ่านโปรไฟล์ของตนเองได้ โดยนโยบายปัจจุบันกำหนดให้ผู้ดูแลระบบ/ผู้บริหารอ่านได้ และผู้ดูแลระบบเขียนได้

## Remaining verification before operational use

- [ ] Run the regression script in CI or a local Node environment; the test source is not evidence that tests have passed.
- [ ] Exercise all seven roles against synthetic accounts in an isolated Supabase project.
- [ ] Exercise four distinct tambon profiles and verify cross-tambon SELECT/INSERT/UPDATE denials for non-privileged roles.
- [ ] Verify explicit allow and deny overrides, inactive accounts, and session revocation.
- [ ] Confirm the deployed Edge Function versions match reviewed source before relying on field-level redaction.
- [ ] Keep Production functions and schema unchanged until a separate explicit rollout approval.

## Operational boundary

This matrix is a read-only policy snapshot. No Production rows, RLS policies, Auth settings, database functions, or Edge Functions were changed while preparing it. The corrected `v67-user-admin` and filtered `v67-application-read` source remain Preview-only.


## Additional audit: payments, expenses, claims, documents, approvals, and reporting

A second read-only inspection of the active Production `pg_policies` definitions on 2026-12-12 found the following behavior. “Direct role branch” means the policy accepts a role without requiring the corresponding per-account permission helper for that branch.

| Table | Observed policy behavior | Permission / scope implication |
|---|---|---|
| `v67_payments` SELECT | `admin`, `executive`, and `auditor` are accepted directly; other staff use `payments.read` and member tambon scope; a member can read their own rows | `payments.read=false` does not revoke the direct role branch |
| `v67_levy_rounds` SELECT | `admin`, `executive`, and `auditor` are accepted directly; treasurer branch checks `payments.read` and same-tambon/non-central fund scope | Explicit deny does not revoke the direct role branch |
| `v67_levy_items` SELECT | Same direct role branch, plus own-member rows and a treasurer branch that checks `payments.read` and member/fund scope | Explicit deny does not revoke the direct role branch; own-member access is a separate path |
| `v67_expenses` SELECT | `admin`, `executive`, and `auditor` are accepted directly; treasurer branch checks `expenses.read` and same-tambon/non-central fund scope | `expenses.read=false` does not revoke the direct role branch |
| `v67_claims` SELECT | `admin`, `executive`, and `auditor` are accepted directly; other staff use `claims.read` with same-tambon scope; members can read their own claims | `claims.read=false` does not revoke the direct role branch |
| `v67_claim_beneficiaries` SELECT | Access is inherited through the related claim; the related-claim policy includes the same direct role branch | Same override bypass as `v67_claims` |
| `v67_claims` UPDATE | `admin` and `executive` are direct role branches; treasurer is permitted within same tambon | No `claims.update` permission is currently represented in the role matrix; confirm intended business authorization before changing |
| `v67_claim_beneficiaries` INSERT/UPDATE | `admin` and `executive` direct branches; registrar is allowed when the related claim belongs to their tambon | Executive/registrar write paths do not check a dedicated claim-beneficiary permission |
| `v67_documents` SELECT | `admin`, `executive`, and `auditor` are direct; registrar, treasurer, and collector can read documents related to records in their tambon; members can read their own | The staff branches do not check `documents.read`; treasurer/collector access exceeds the currently listed default permission matrix, though row scope is enforced |
| `v67_documents` INSERT | Registrar requires `documents.create`; treasurer requires `expenses.create` or `claims.read`, with related-record tambon scope | Treasurers may upload documents through permissions other than `documents.create`; verify whether this is intentional |
| `v67_audit_events` SELECT | `admin` and `auditor` are direct role branches | `audit.read=false` does not revoke these branches |
| `v67_approval_requests` SELECT | `admin`, `executive`, and `auditor` direct; requester and assignee can also read their own requests | Direct role branches do not check `approvals.read`; self/assigned visibility is independent |
| `v67_approval_requests` INSERT | Allowed by role (`admin`, `registrar`, `treasurer`, `collector`) and requester identity, without a permission-helper check | Role-based create is not tied to a dedicated create permission |

### Reporting surface

The database catalog search found no public table/view/materialized-view or public/private function with a name matching report/receipt. This is not proof that reports have no separate access path: the website may assemble reports from underlying tables or use differently named objects. Until frontend report queries and any RPC/Edge Function paths are inspected, report authorization should be treated as inherited from the source tables listed above, not as independently verified.

### Priority for staging remediation

1. Align read policies with explicit permission overrides where per-account deny is intended, while retaining own-member access and existing tambon/fund restrictions.
2. Decide whether `executive` should retain direct write access to claims and claim beneficiaries, and whether treasurer claim updates are intended without a dedicated update permission.
3. Decide whether treasurer/collector document reads and treasurer document uploads are intentional; if so, add those permissions explicitly to the permission matrix/UI rather than leaving them implicit in RLS.
4. Add a dedicated approval-request creation permission if account-level control is required.
5. Inspect report UI queries, RPCs, and Edge Functions before signing off report access.

No Production policy, function, row, or storage object was changed during this audit. These findings are a policy snapshot, not a runtime role-by-role test.


### Supabase Storage audit: private `docs` bucket

A read-only inspection of `storage.buckets`, `storage.objects` policies, and the `app_role()` helper found an additional mismatch:

- The `docs` bucket is private (`public=false`).
- Storage SELECT grants access to every object in bucket `docs` for roles `admin`, `treasurer`, `registrar`, and `auditor`. The policy does not check `v67_documents` row ownership, tambon, member/application/claim relationship, or a per-account `documents.read` override.
- Storage INSERT and UPDATE are granted to `admin`, `treasurer`, and `registrar`; DELETE is admin-only. These policies are bucket-and-role based and do not enforce a related-record/tambon scope.
- `app_role()` delegates to `private.current_app_role()`, which reads `auth.users.raw_app_meta_data` and requires `app_active=true`. It allows `admin`, `treasurer`, `registrar`, `auditor`, and `collector`, but not `executive` or `member`.
- This differs from the `v67_documents` table policy: executive can read document metadata but cannot pass the Storage role allowlist to fetch the object; collector can read scoped metadata but is not allowed by the Storage SELECT policy. Conversely, the Storage policy can expose all objects in the private bucket to its allowed roles, even where the document table policy would otherwise limit row visibility.

**Risk and priority:** this is the highest-priority document-access finding in this audit. A private bucket alone does not provide per-document authorization when Storage policies grant bucket-wide SELECT to roles. Before operational reliance, stage a design where object paths are bound to document records and enforce the same role, tambon, and ownership checks for both object SELECT and write operations. Validate signed-URL creation and expiry as well. Do not loosen or change the live policies during this audit.

The Storage role helper also uses Auth app metadata, whereas the table RLS uses the active `v67_profiles` record. Confirm that role changes and account deactivation update/revoke both sources consistently.


### Auth metadata synchronization defect (confirmed in deployed V67 admin function)

A read-only source review of the active `v67-user-admin` Edge Function (version 9) found that:

- Account creation writes `app_role`, `is_active`, and `permission_overrides` to `v67_profiles`; the Auth user is created with `user_metadata` only.
- Account updates and deactivation update `v67_profiles`, apply an Auth ban, and sign out sessions, but do not synchronize `raw_app_meta_data.app_role` or `raw_app_meta_data.app_active`.
- The Storage `app_role()` helper reads `auth.users.raw_app_meta_data`, while the main V67 table policies read `v67_profiles`.

A read-only aggregate comparison on 2026-12-12 (no user IDs, emails, or individual records returned) found:
- 3 profiles in the comparison set.
- 1 profile role differs from Auth app metadata.
- 1 active profile does not have `app_active=true` in Auth app metadata.
- No inactive profile in the comparison set retained `app_active=true`.

This confirms that the two authorization sources are not fully synchronized. The current account-management function must be updated in a staged implementation to synchronize trusted Auth app metadata on create, role change, and active-state change, with fail-closed behavior and rollback/error handling. The same staged work must reconcile Storage policies with document-level ownership/tambon rules. Do not bulk-rewrite Auth metadata or change the active function as part of this audit.

### Legacy file-object mapping limitation

The frontend's V61 attachment path stores large binary values as opaque `b:<hash>` tokens in the legacy KV payload, uploads those objects to the `docs` bucket, and later obtains signed URLs directly from Storage. The token/path is not created from a `v67_documents.id` or its `storage_path`; the V67 document table has explicit `storage_bucket` and `storage_path` fields but the legacy attachment flow does not use them.

Therefore, simply adding a join to `v67_documents` in a Storage policy would not authorize legacy objects reliably. A safe migration needs an explicit object-to-record manifest, a staged backfill/verification process, and a compatibility window. Preserve existing object keys and KV payloads until counts and checksums prove the mapping is complete. Do not move, rename, or delete current objects during Preview work.


### Preview implementation prepared: trusted Auth metadata synchronization

The Preview branch now contains a source-only change to `supabase/functions/v67-user-admin/index.ts`:

- New accounts receive trusted `app_metadata.app_role` and `app_metadata.app_active` at creation, matching the initial V67 profile.
- Role and active-state changes read the existing Auth app metadata, preserve unrelated keys, and synchronize `app_role` / `app_active`.
- If Auth metadata synchronization fails after the profile update, the function attempts to restore the previous profile values and returns an error rather than reporting success.
- Audit metadata records that synchronization succeeded.

A static regression assertion was added to `tests/v91-regression.mjs` for creation, update, and rollback behavior.

**Important:** this is code staged in GitHub only. The active Production Edge Function remains unchanged (version 9). Vercel Preview does not deploy Supabase Edge Functions, and this change has not been runtime-tested against Auth. Before any live deployment, run isolated tests for account creation, role change, activation, deactivation, Auth update failure/rollback, and unrelated app-metadata preservation. Then deploy only after explicit approval.
