# V101.41 — Production login and role-scoped read readiness

Status: repository-only security review. This document does not enable a new role, change Supabase, or deploy code.

## Current login boundary

Production staff login remains intentionally restricted to an active `v67_profiles` row with `app_role = 'admin'`. A valid Supabase Auth token is not, by itself, an application session. The app session is created only after profile validation, the Production role gate, and the read-only cloud load all succeed.

The login-stage diagnostic change in PR #161 preserves the Supabase Auth session when a later profile, role, or cloud-read step fails. It does not mark the application as authenticated and does not bypass the Production role gate.

## Why the all-table loader cannot be opened to every staff role

`V67Adapter.load()` currently requests a broad set of normalized tables in one `Promise.all`. RLS policies intentionally grant different tables and rows to different roles. One denied table can reject the entire load, while treating every denied table as an empty list would hide authorization failures and could make reports appear complete when they are not.

The repository policy history also contains deliberate differences that must be preserved:

- `v67_members`: requires effective `members.read` and applies role/tambon scope, with a separate own-member exception.
- `v67_applications`: the December 17, 2026 policy migration narrowed direct reads to Admin or an active Registrar with effective `applications.read` in the matching tambon. Executive and Auditor must not be given broad direct table access.
- `v67_payments`: read access is role- and permission-scoped; member/tambon/fund relationships matter.
- `v67_expenses`: Executive/Auditor read paths differ from Treasurer's fund/tambon-scoped path.
- `v67_funds`: Treasurer reads are scoped; Admin/Executive have broader read access.
- `v67_audit_events`: read access is separately permission-gated.
- Member-fund links, beneficiaries, claims, levy data, documents, profiles, and notifications each have their own row policies and dependencies.

These facts are source-level policy evidence. They are not a substitute for a fresh live Production catalog parity check, and they do not prove that every deployed migration is in sync with the repository.

## Required design for the next implementation

1. Define a role-to-resource manifest from the latest deployed RLS policies, including permission overrides and tambon/fund/member scope.
2. Split loading into explicit resource groups instead of one all-table `Promise.all`.
3. Keep required resources distinct from optional resources. A 401/403 on a required resource must fail closed with a clear diagnostic; it must never be converted to an empty successful result.
4. Use per-resource column allowlists. Do not fetch encrypted identity/bank fields, application payloads, broad notification bodies, or other sensitive fields unless the view has a documented need and a separate authorization decision.
5. Preserve table relationships and scope when deriving dashboard totals. Do not combine partial datasets into apparently complete totals.
6. Add role-specific integration tests for all seven roles, explicit allow/deny permission overrides, four tambons, central/local funds, own-member access, and cross-tambon denial.
7. Verify against a disposable no-cost Supabase-compatible environment before any live schema, RLS, or function change. Never use real Production records as test fixtures.

## Current safe state

- Production Admin-only login gate remains in place.
- Business data reads are still read-only.
- No business-table writes, receipt allocation, or approval transitions are enabled by this work.
- No Supabase schema, RLS, Auth, Storage, or Edge Function changes were made.
- No Preview, Merge, or Deploy was performed.

## Approval boundary

Do not merge PR #161 or enable non-Admin Production login until the staged-login regression tests, deployed-policy parity review, and role-scoped loader integration tests have been reviewed. Any future Production enablement requires explicit approval.
