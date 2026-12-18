# V101.43 — Role-scoped read policy matrix

Status: repository-derived implementation specification. This is **not** a live Production policy parity certificate and does not enable non-Admin access.

## Gate

The Production staff login and session revalidation gate must remain Admin-only while `V67Adapter.load()` requests all 17 resources together. A role-specific manifest is not safe until every required resource, projection, row scope, and completeness rule is tested against the deployed RLS catalog with disposable JWT fixtures.

Never translate a 401/403 into an empty array. Never calculate balances, arrears, collection totals, or reports from a partially loaded dataset.

## Read policy matrix derived from migrations on main

The matrix below describes the repository's final known policy behavior, not a guarantee that Production has the same migration state. Permission overrides are evaluated by `private.v67_has_permission(text)`; role defaults alone do not grant table access.

| Resource | Confirmed read paths | Loader decision before runtime parity |
|---|---|---|
| `v67_tambons` | Any authenticated profile | Shared lookup; project only id/code/name/active. |
| `v67_profiles` | Self; Admin; Executive | Self-only profile for ordinary roles. Executive/Admin may read broader profile data only when the feature requires it; never load permission overrides for display as authority. |
| `v67_members` | Effective `members.read`; Admin/Executive/Auditor global; other staff tambon-scoped; linked member self-read | Role-scoped, tambon-scoped projection. Exclude ciphertext and unnecessary identity/contact fields. |
| `v67_funds` | Admin/Executive/Auditor; Treasurer with `funds.read` for own-tambon non-central funds | Treasurer must not receive central or other-tambon fund rows. |
| `v67_member_funds` | Admin/Executive/Auditor; own linked member; Treasurer with `members.read` for own-tambon member + own-tambon non-central fund | Never infer access from role alone; include both member and fund scope. |
| `v67_member_beneficiaries` | Admin/Executive/Auditor; own linked member; Registrar with `members.read` for own-tambon member | Sensitive. Keep out of default staff manifest; add only a minimized projection for a verified workflow. |
| `v67_applications` | Admin; Registrar with `applications.read` in own tambon | **Blocked for generic browser loading**: row includes `applicant_data` JSON that may contain ID-card, address, contact and beneficiary data. Use a dedicated minimized read DTO/endpoint before Registrar access. |
| `v67_payments` | Admin/Executive/Auditor; effective `payments.read` for payments whose member is in caller tambon; linked member self-read | Treasurer and Collector can be tambon-scoped by permission; never load global payments for them. |
| `v67_claims` | Admin/Executive/Auditor; effective `claims.read` in caller tambon; linked member self-read | Scope by claim tambon and own-member path. |
| `v67_claim_beneficiaries` | Admin/Executive/Auditor; effective `claims.read` for a claim in caller tambon; linked member's own claim | Sensitive. Omit encrypted ID-card and bank-account fields; keep out of general dashboard manifest. |
| `v67_expenses` | Admin/Executive/Auditor; Treasurer with `expenses.read` for own-tambon non-central funds | Required finance resource for Treasurer; if denied, finance view is restricted and totals are unavailable, not zero. |
| `v67_levy_rounds` | Admin/Executive/Auditor; Treasurer with `payments.read` for own-tambon non-central fund | Same finance completeness rule; do not mix funds. |
| `v67_levy_items` | Admin/Executive/Auditor; linked member self-read; Treasurer with `payments.read` and own-tambon member + own-tambon non-central fund | Scope both member and fund; no partial arrears totals. |
| `v67_documents` | Admin/Executive/Auditor; linked member self-read; Registrar/Treasurer/Collector for related member/application/claim in own tambon | Metadata only. File bytes and signed URLs require a separate per-document authorization flow. |
| `v67_audit_events` | Admin and Auditor | Never expose to other staff or members. Append-only; no client mutation. |
| `v67_notification_outbox` | Admin; recipient user; recipient linked member | Recipient-scoped only. Do not fetch body/payload for general staff dashboards. |
| `v67_app_settings` | Authenticated SELECT policy in the reviewed core migration | Do not include wholesale. Define an explicit public-to-staff settings allowlist before loading. |
| `v70_donations` | Admin/Executive/Auditor; Treasurer with `payments.read` for own-tambon non-central fund | Same fund scope and completeness rules as finance; no Collector path is assumed. |

## Proposed role manifests (candidate only)

- **Admin**: current full administrative read capability, still with minimized projections and explicit completeness checks.
- **Executive**: global oversight resources supported by RLS: members, funds, payments, claims, expenses, levy rounds/items, claim beneficiaries (only if required), member-fund links, documents, donations, and audit is **not** included (Audit is Admin/Auditor only). Applications are excluded by the latest policy.
- **Treasurer**: own-tambon non-central funds, members in own tambon, payments for own-tambon members, claims only if the explicit claims permission path is granted (role default currently has claims.read), expenses/levy/donations only for own-tambon non-central funds, and member-fund links only where both member and fund scope match. No applications, global profiles, audit, or unrestricted beneficiaries.
- **Registrar**: own-tambon members, documents related to own-tambon records, and applications only through a minimized DTO. Do not use the direct applications table projection because it exposes `applicant_data`.
- **Collector**: own-tambon members, payments for own-tambon members when `payments.read` is effective, and related document metadata. No global finance, claims, applications, profiles, or audit.
- **Auditor**: global read-only oversight resources supported by RLS, including audit events. Applications are excluded by the latest policy even though the role default lists `applications.read`.
- **Member**: own-member records only through a dedicated member-portal manifest. Never reuse a staff loader.

These are candidates for design, not permission grants. Every candidate must be checked against the final deployed catalog and tested with positive and negative JWT cases.

## Required loader contract

Each resource manifest must declare:
1. Required or optional status for each screen, not just each role.
2. Exact column projection; no `select=*`.
3. Row scope (global, tambon, fund, member, recipient).
4. Completeness semantics and whether a denied optional resource disables a feature.
5. Whether the data contains PII, financial details, encrypted fields, or document metadata.
6. Error handling: required denial blocks the affected screen; optional denial produces an explicit unavailable state.
7. A prohibition on deriving totals from incomplete resource sets.

## Test requirements before opening any role

Use disposable identities and fixture data only:
- Seven roles, four tambons, and both central/non-central funds.
- Each relevant permission override: absent, explicit allow, explicit deny, malformed value.
- Cross-tambon reads and writes, own-member access, and recipient-only notifications.
- Treasurer central-fund denial and dual member/fund scope.
- Registrar application DTO projection with an assertion that raw `applicant_data` is never returned.
- Claim beneficiary projection excludes encrypted ID-card and bank-account columns.
- Missing/denied required resources never become empty arrays or zero-valued finance totals.
- Compare the final repository migration/policy manifest with the deployed catalog before any role is enabled.

## Explicit boundary

- No Supabase query, schema, RLS, grant, Auth, Storage, or Edge Function change was performed.
- No non-Admin Production login was enabled.
- No Vercel Preview, Merge, or Production deployment is authorized by this branch.
- No real member or financial records are used as fixtures.
