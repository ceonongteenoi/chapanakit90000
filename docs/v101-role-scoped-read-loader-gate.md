# V101.42 — Role-scoped read loader implementation gate

Status: source-derived security contract. This is not a live Production authorization report. It does not enable staff roles or change Supabase.

## Why the current loader must remain Admin-only

The Production loader currently fetches all 17 resources in one `Promise.all`:

`v67_tambons`, `v67_funds`, `v67_members`, `v67_member_funds`, `v67_member_beneficiaries`, `v67_applications`, `v67_payments`, `v67_claims`, `v67_claim_beneficiaries`, `v67_expenses`, `v67_levy_rounds`, `v67_levy_items`, `v67_profiles`, `v67_notification_outbox`, `v67_audit_events`, `v67_app_settings`, and `v70_donations`.

That architecture is not compatible with partial RLS visibility. One denied table rejects the whole load. Converting 401/403 into an empty array would be worse: it could produce dashboards and financial totals that look complete while silently omitting records.

The login and session-revalidation gates therefore remain Admin-only until each role has a dedicated resource manifest and completeness contract.

## Final role defaults from the latest repository permission helper

The latest source definition is `20261216031204_v10115_approval_guard_admin_takeover_audit_v2.sql`.

| Role | Default permission keys |
|---|---|
| Admin | All permissions; helper returns true before evaluating overrides. |
| Executive | `dashboard.read`, `members.read`, `applications.read`, `payments.read`, `claims.read`, `expenses.read`, `reports.read`, `approvals.decide`, `audit.read`. |
| Treasurer | `dashboard.read`, `members.read`, `payments.read/create/update`, `claims.read`, `expenses.read/create/update`, `funds.read`, `reports.read`, `approvals.read`. |
| Registrar | `dashboard.read`, `members.read/create/update`, `applications.read/create/update`, `documents.read/create`, `claims.create`, `reports.read`. |
| Collector | `dashboard.read`, `members.read`, `payments.read/create`, `reports.read`. |
| Auditor | `dashboard.read`, `members.read`, `applications.read`, `payments.read`, `claims.read`, `expenses.read`, `funds.read`, `reports.read`, `audit.read`. |
| Member | `member_portal.read`, `member_requests.create`. |

For non-Admin roles, an explicit `permission_overrides` value of true or false takes precedence over the role default. Invalid override values fail closed. These are default helper permissions, not a guarantee that a table policy grants access: RLS predicates, tambon/fund/member scope, and table-specific role checks still apply.

## Read policy constraints that affect loader design

- `v67_applications`: latest migration `20261217074639_tighten_application_read_to_admin_and_scoped_registrar_20261217.sql` allows Admin, or Registrar with effective `applications.read` in the caller's tambon. Executive and Auditor are intentionally excluded despite having the default permission key.
- `v67_members`: effective `members.read` plus row-scope rules; own-member visibility is a separate path.
- `v67_payments`: Admin, Executive and Auditor have oversight read access; Treasurer access is permission- and row-scope-dependent. Do not infer that Collector can read payment rows merely because its default helper includes `payments.read`; the current table policy must be checked separately.
- `v67_claims`: Admin, Executive and Auditor oversight, scoped permission-based reads, and own-member visibility are distinct paths.
- `v67_expenses`: Admin, Executive and Auditor oversight; Treasurer is restricted to own-tambon non-central funds with effective `expenses.read`.
- `v67_funds`: Admin, Executive and Auditor oversight; Treasurer is limited to own-tambon non-central funds with `funds.read`.
- `v67_member_funds`: Admin/Executive/Auditor oversight, own-member access, and scoped member-read access. Treasurer access is not equivalent to unrestricted all-member access.
- `v67_profiles`: self-read plus Admin/Executive read. A role-specific loader must not expect every staff role to enumerate all profiles.
- `v67_member_beneficiaries`: contains sensitive personal data; only include it in a role manifest where the corresponding RLS and field-minimization contract is explicit.
- `v67_audit_events`, `v67_notification_outbox`, `v67_app_settings`, `v67_documents`, and claim-beneficiary data need independent policy review before inclusion. Do not assume access based on dashboard role labels.

## Frontend/backend permission-name translation

The UI still uses legacy permission names such as `member.view`, `fin.view`, and `app.edit`. `V67_OLD_PERMS` translates database permission keys to those legacy names, and `v67MapOverrides` translates profile overrides back to the UI's allow/deny lists.

This mapping is presentation compatibility only. It must not be treated as the authorization source. Supabase RLS and the latest `private.v67_has_permission(text)` helper remain authoritative. Tests should cover every mapping entry and ensure unknown database keys are not accidentally converted into a grant.

## Safe next implementation sequence

1. Capture the current final policy definitions for every loader resource from the repository migration chain and compare them to the deployed catalog using read-only inspection.
2. Define resource manifests per role, including required vs optional data, exact columns, row scope, and completeness semantics.
3. Split loading into small resource groups. Never issue a broad all-table `Promise.all` for non-Admin roles.
4. Treat permission denial on a required resource as an explicit restricted state. Optional resources may be omitted only when the UI labels the corresponding capability unavailable and does not compute incomplete totals.
5. Remove `applicant_data` from generic broad loading until a minimized field/view contract is designed; application payloads may contain ID-card, address, contact, and beneficiary data.
6. Keep encrypted ID/bank fields, raw document content, full notification bodies, and unnecessary profile data out of browser projections.
7. Build disposable-environment JWT integration tests for all seven roles, four tambons, central/non-central funds, permission overrides, own-member access, and cross-tambon denial.
8. Only then propose opening each role's login gate. Do not change the Production gate as part of a documentation or source-only test PR.

## Explicit boundary

- No Supabase reads or writes were performed for this source review.
- No schema, RLS, grant, Auth, Storage, or Edge Function change.
- No business write path enabled.
- No Vercel Preview, Merge, or Deploy.
