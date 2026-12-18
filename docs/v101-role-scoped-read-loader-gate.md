# V101.42 — Role-scoped read loader implementation gate

Status: source-derived security contract. This is not a live Production authorization report. It does not enable staff roles or change Supabase.

## Why the current loader must remain Admin-only

The Production loader currently fetches 17 resources in one `Promise.all`: tambons, funds, members, member-fund links, member beneficiaries, applications, payments, claims, claim beneficiaries, expenses, levy rounds, levy items, profiles, notification outbox, audit events, app settings, and donations.

That architecture is incompatible with partial RLS visibility. One denied table rejects the entire load. Converting 401/403 into an empty array would be worse: it could produce dashboards and financial totals that look complete while silently omitting records.

The login and session-revalidation gates therefore remain Admin-only until each role has a dedicated resource manifest and a completeness contract.

## Default permissions from the latest repository helper

Source: `20261216031204_v10115_approval_guard_admin_takeover_audit_v2.sql`.

| Role | Default permission keys |
|---|---|
| Admin | All permissions; helper returns true before evaluating overrides. |
| Executive | `dashboard.read`, `members.read`, `applications.read`, `payments.read`, `claims.read`, `expenses.read`, `reports.read`, `approvals.decide`, `audit.read`. |
| Treasurer | `dashboard.read`, `members.read`, `payments.read/create/update`, `claims.read`, `expenses.read/create/update`, `funds.read`, `reports.read`, `approvals.read`. |
| Registrar | `dashboard.read`, `members.read/create/update`, `applications.read/create/update`, `documents.read/create`, `claims.create`, `reports.read`. |
| Collector | `dashboard.read`, `members.read`, `payments.read/create`, `reports.read`. |
| Auditor | `dashboard.read`, `members.read`, `applications.read`, `payments.read`, `claims.read`, `expenses.read`, `funds.read`, `reports.read`, `audit.read`. |
| Member | `member_portal.read`, `member_requests.create`. |

For non-Admin roles, explicit `permission_overrides` true/false values take precedence over role defaults. Invalid values fail closed. These are helper defaults, not a guarantee that a table policy grants access: RLS predicates, tambon/fund/member scope, and table-specific role checks still apply.

## Read-policy constraints

- `v67_applications`: the latest policy allows Admin, or Registrar with effective `applications.read` in the caller's tambon. Executive and Auditor are excluded despite having the default permission key.
- `v67_members`: effective `members.read` plus row-scope rules; own-member visibility is a separate path.
- `v67_payments`: Admin, Executive and Auditor have oversight read access; Treasurer access is permission- and row-scope-dependent. Do not infer Collector table access solely from its default `payments.read` key.
- `v67_claims`: Admin, Executive and Auditor oversight, scoped permission reads, and own-member visibility are distinct paths.
- `v67_expenses`: Admin, Executive and Auditor oversight; Treasurer is restricted to own-tambon non-central funds with `expenses.read`.
- `v67_funds`: Admin, Executive and Auditor oversight; Treasurer is limited to own-tambon non-central funds with `funds.read`.
- `v67_member_funds`: Admin/Executive/Auditor oversight, own-member access, and scoped member-read access. Treasurer access is not equivalent to unrestricted all-member access.
- `v67_profiles`: self-read plus Admin/Executive read. Other staff roles must not expect to enumerate every profile.
- `v67_member_beneficiaries`: contains sensitive personal data; include only with an explicit RLS and field-minimization contract.
- `v67_audit_events`, `v67_notification_outbox`, `v67_app_settings`, `v67_documents`, and claim-beneficiary data require independent policy review before inclusion.

## Frontend/backend permission translation

The UI uses legacy names such as `member.view`, `fin.view`, and `app.edit`. `V67_OLD_PERMS` translates database permission keys to those names; `v67MapOverrides` maps profile overrides into UI allow/deny lists.

This is presentation compatibility only. It is not the authorization source. Supabase RLS and `private.v67_has_permission(text)` remain authoritative. Unknown database keys must never be converted into a grant.

## Implementation sequence

1. Compare final repository policy definitions with the deployed catalog using read-only inspection.
2. Define resource manifests per role: required/optional resources, exact columns, row scope, and completeness semantics.
3. Split loading into small resource groups. Never issue a broad all-table `Promise.all` for non-Admin roles.
4. Treat denial on a required resource as an explicit restricted state. Optional resources may be omitted only when the UI labels the capability unavailable and does not calculate incomplete totals.
5. Remove `applicant_data` from generic broad loading until a minimized view/field contract is designed; application payloads may contain ID-card, address, contact, and beneficiary data.
6. Keep encrypted ID/bank fields, raw document content, full notification bodies, and unnecessary profile data out of browser projections.
7. Build disposable-environment JWT integration tests for all seven roles, four tambons, central/non-central funds, overrides, own-member access, and cross-tambon denial.
8. Only then propose opening each role's login gate. Do not change the Production gate in a documentation or source-only test PR.

## Explicit boundary

- No Supabase reads or writes were performed for this source review.
- No schema, RLS, grant, Auth, Storage, or Edge Function change.
- No business write path enabled.
- No Vercel Preview, Merge, or Deploy.
