# V103.56 — Security State Reconciliation

Date: 2026-12-23  
Base: `main` at `53a6f9f0e0c6be07ef460cd9cac933f682e80e33`

## Purpose

Reconcile earlier V101 member/fund security findings with the later migration chain and the current Production drift audit. This is a repository-only review and regression guard. It does not change SQL, RLS, Auth, Edge Functions, member data, or deployment.

## Verified current design

### 1. Role, tambon and fund scope

- The base V67 profile has one active role, one profile tambon and permission overrides.
- Funds have a tambon and an `is_central` flag.
- Treasurer member-fund reads are scoped by effective `members.read`, the member's tambon, and a non-central fund in the same tambon.
- Treasurer member-fund writes are scoped by effective `funds.update`, the member's tambon, and a non-central fund in the same tambon. Admin retains cross-tambon access.
- This is **tambon-wide non-central scope**, not an individual user-to-fund assignment model. The reviewed schema has no authoritative per-user fund-assignment relation.
- Central-fund relationship management is Admin-only under the reviewed policy chain. The schema does not encode the central fund's exact four-tambon coverage as a normalized mapping.

### 2. Relationship lifecycle hardening

The V101.54 candidate migration and its disposable PostgreSQL regression suite cover:
- Ordinary authenticated UPDATE limited to `status` and `joined_at`; `member_id` and `fund_id` are not ordinary update fields.
- New links and reactivation require an active fund.
- Existing links to a fund later deactivated can still be ended/inactivated.
- Ordinary authenticated hard DELETE is revoked.
- INSERT/UPDATE/DELETE row audit is attached to `v67_member_funds`.

The later V101.60 migration replaces the earlier custom-GUC bypass with a one-use correction capability bound to transaction, backend, actor, relationship and exact old/new identity. V101.63 adds an idempotent Admin correction RPC and transactional operation ledger. V101.65 revokes the legacy six-argument correction RPC from API roles, including the residual `service_role` grant.

The Production drift audit dated 2026-12-21 explicitly records V101.60, V101.63 and V101.65 in the live migration history, and confirms the V2 correction RPC is authenticated-only with a body-level active-Admin check. The static source and disposable PostgreSQL workflow do not, by themselves, prove that every repository file equals the deployed database or Edge Function state.

### 3. Test ordering matters

The PostgreSQL workflow intentionally runs the baseline V67 RLS smoke suite first. That suite reproduces the pre-hardening identity reassignment, inactive-fund insert and hard-delete gaps as known-gap detectors in rolled-back synthetic transactions.

Only after that baseline does the workflow apply V101.54 and run `tests/postgres/v10154-member-fund-hardening.sql`, followed by V101.55, V101.60, V101.63 and V101.65 tests. Do not read the baseline's "KNOWN POLICY GAP" notices as proof that the later hardening tests are absent; they describe the earlier policy state.

## Remaining decision and release gates

1. **Individual Treasurer fund assignment:** choose whether Treasurer may manage every non-central fund in the assigned tambon, or only individually assigned funds. V102.22 records this as unresolved for payment-proof authorization. Do not silently add a new assignment table or broaden central-fund access.
2. **Payment-proof authorization:** remain disabled until the scope model and permissions for Treasurer, Collector, Executive, Auditor, Registrar and Member are selected and tested.
3. **Application-to-fund identity:** `v67_applications` still has no normalized authoritative `fund_id` in the reviewed core schema. Same-fund duplicate blocking and cross-fund warnings must not infer fund identity from tambon, label text or browser state.
4. **Welfare fund:** keep collection-only; do not enable application or membership workflows without explicit approval.
5. **Production source drift:** the V103.22 audit records that deployed `v70-sync` v7 differs from repository source and still has a generic application entity. Do not assume a GitHub change has reached Production; reconcile and test the deployed function before relying on repository behavior.

## Evidence files

- `docs/v101-member-fund-rls-scope-contract.md`
- `docs/v101-member-fund-remediation-plan.md`
- `docs/V10222-treasurer-fund-assignment-decision-gate.md`
- `docs/V10322-production-edge-function-drift-audit.md`
- `supabase/migrations/20261218090000_v10154_harden_member_fund_relationships.sql`
- `supabase/migrations/20261220120000_v10160_nonforgeable_member_fund_correction.sql`
- `supabase/migrations/20261220133000_v10163_admin_correction_idempotency.sql`
- `supabase/migrations/20261220150000_v10165_revoke_legacy_admin_correction_service_role.sql`
- `.github/workflows/v101-postgres-rls-runtime.yml`

## Non-actions

No Production SQL or data was changed. No Auth/RLS/Storage change, Edge Function deployment, Preview, Merge or Production deployment is performed by this review.
