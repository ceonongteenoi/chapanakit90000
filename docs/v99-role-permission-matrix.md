# V99 role and data-access matrix

**Snapshot date:** 2026-12-12  
**Source:** read-only inspection of the active Production database function `private.v67_has_permission(text)` and the current `v67` RLS policies. This document records observed policy behavior; it does not change Production.

## How permission resolution works

1. The caller must have an active row in `public.v67_profiles`.
2. If `permission_overrides` contains the requested key and its value is a boolean, that value replaces the role default. An explicit `false` is a deny; an explicit `true` is a grant.
3. Otherwise the role default below applies.
4. Permission checks do not replace row-level security. RLS still limits which rows a permitted user can read or change.

## Base role permissions

| Permission | Admin | Executive | Treasurer | Registrar | Collector | Auditor | Member |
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

**Note:** Admin's database function returns `true` for any permission key unless that key has an explicit boolean override. The table shows named permissions observed in the role function, not an exhaustive list of possible future keys.

## Sensitive fields in application reads

| Field | Default visibility | Per-account override |
|---|---|---|
| Applicant/beneficiary ID-card number | Admin and Registrar | `applications.idcard.read` |
| Health answers | Admin only | `applications.health.read` |

The filtered read Edge Function checks the authenticated user's active profile and applies these field-level rules after row access is authorized through RLS. Health permission is independent of the ordinary application-read permission. An explicit boolean override takes precedence over the default.

## Observed row-level scope

- `v67_applications`: Admin, Executive, and Auditor have cross-tambon SELECT under the current policy. Other permitted application readers are restricted to their profile tambon. Create/update policies require the relevant application permission and restrict non-admin staff to their tambon.
- `v67_members`: Admin, Executive, and Auditor can read across tambons; other staff readers are scoped to their tambon, with a separate own-member relationship path. Delete is Admin-only.
- `v67_funds`: Admin, Executive, and Auditor can read across tambons. Treasurer reads are restricted to the same tambon and non-central funds. Writes are Admin or same-tambon Treasurer for non-central funds.
- `v67_member_funds`: cross-tambon reads are available to Admin, Executive, and Auditor; member self-relationship and same-tambon Treasurer paths are separately constrained. Writes are Admin or same-tambon Treasurer under the current policies.
- `v67_profiles`: users can read their own profile; Admin/Executive read access and Admin write access are defined by the current policies.

## Remaining verification before operational use

- [ ] Run the regression script in CI or a local Node environment; the test source is not evidence that tests have passed.
- [ ] Exercise all seven roles against synthetic accounts in an isolated Supabase project.
- [ ] Exercise four distinct tambon profiles and verify cross-tambon SELECT/INSERT/UPDATE denials for non-privileged roles.
- [ ] Verify explicit allow and deny overrides, inactive accounts, and session revocation.
- [ ] Confirm the deployed Edge Function versions match reviewed source before relying on field-level redaction.
- [ ] Keep Production functions and schema unchanged until a separate explicit rollout approval.

## Operational boundary

This matrix is a read-only policy snapshot. No Production rows, RLS policies, Auth settings, database functions, or Edge Functions were changed while preparing it. The corrected `v67-user-admin` and filtered `v67-application-read` source remain Preview-only.
