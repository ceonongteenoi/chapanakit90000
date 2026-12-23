import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");
const [scope, hardening, capability, idempotency, legacyRevoke, workflow, baselineRuntime, hardeningRuntime, decision, productionAudit, spec] = await Promise.all([
  read("supabase/migrations/20261201014533_v70_scope_member_funds_reads_by_tambon.sql"),
  read("supabase/migrations/20261218090000_v10154_harden_member_fund_relationships.sql"),
  read("supabase/migrations/20261220120000_v10160_nonforgeable_member_fund_correction.sql"),
  read("supabase/migrations/20261220133000_v10163_admin_correction_idempotency.sql"),
  read("supabase/migrations/20261220150000_v10165_revoke_legacy_admin_correction_service_role.sql"),
  read(".github/workflows/v101-postgres-rls-runtime.yml"),
  read("tests/postgres/v101-rls-runtime.sql"),
  read("tests/postgres/v10154-member-fund-hardening.sql"),
  read("docs/V10222-treasurer-fund-assignment-decision-gate.md"),
  read("docs/V10322-production-edge-function-drift-audit.md"),
  read("docs/V10356-security-state-reconciliation.md"),
]);

test("Treasurer member-fund read scope is permission + same tambon + non-central fund", () => {
  assert.match(scope, /private\.v67_has_permission\('members\.read'\)/);
  assert.match(scope, /m\.tambon_id = private\.v67_profile_tambon\(\)/);
  assert.match(scope, /f\.tambon_id = private\.v67_profile_tambon\(\)/);
  assert.match(scope, /f\.is_central = false/);
});

test("V101.54 restricts ordinary updates, inactive-fund links, hard deletes and adds row audit", () => {
  assert.match(hardening, /grant update \(status, joined_at\) on table public\.v67_member_funds to authenticated/i);
  assert.match(hardening, /new\.member_id is distinct from old\.member_id/i);
  assert.match(hardening, /new\.fund_id is distinct from old\.fund_id/i);
  assert.match(hardening, /revoke delete on table public\.v67_member_funds from authenticated/i);
  assert.match(hardening, /new member-fund relationship requires an active fund/i);
  assert.match(hardening, /reactivated member-fund relationship requires an active fund/i);
  assert.match(hardening, /after insert or update or delete on public\.v67_member_funds/i);
  assert.match(hardeningRuntime, /Inactive fund insert unexpectedly succeeded/);
  assert.match(hardeningRuntime, /member_funds DELETE unexpectedly succeeded/);
  assert.match(hardeningRuntime, /Member-fund audit event is missing the authenticated actor/);
});

test("V101.60 correction capability cannot be forged through caller-set GUC values", () => {
  assert.match(capability, /transaction_id xid8/i);
  assert.match(capability, /backend_pid integer/i);
  assert.match(capability, /actor_id uuid/i);
  assert.match(capability, /delete from private\.v67_member_fund_correction_capabilities/i);
  assert.match(capability, /c\.new_fund_id = new\.fund_id/i);
  assert.doesNotMatch(capability, /current_setting\('app\.v67_member_fund_correction'/i);
});

test("V101.63 correction RPC is idempotent and V101.65 retires legacy API grants", () => {
  assert.match(idempotency, /on conflict \(user_id, operation_key\) do nothing/i);
  assert.match(idempotency, /OPERATION_KEY_REUSED_WITH_DIFFERENT_PAYLOAD/);
  assert.match(idempotency, /status = 'completed'[\s\S]*response = v_response/i);
  assert.match(legacyRevoke, /from public, anon, authenticated, service_role/i);
});

test("workflow distinguishes baseline gap detectors from post-hardening regression tests", () => {
  const baseline = workflow.indexOf("-f /tmp/v101-rls-runtime.sql");
  const applyHardening = workflow.indexOf("-f /tmp/20261218090000_v10154_harden_member_fund_relationships.sql");
  const postHardening = workflow.indexOf("-f /tmp/v10154-member-fund-hardening.sql");
  assert.ok(baseline >= 0 && applyHardening > baseline && postHardening > applyHardening);
  assert.match(baselineRuntime, /KNOWN POLICY GAP: same-tambon member_id reassignment/);
  assert.match(baselineRuntime, /KNOWN POLICY GAP: scoped Treasurer can hard-delete/);
  assert.match(spec, /baseline V67 RLS smoke suite first[\s\S]*?Only after that baseline does the workflow apply V101\.54/);
});

test("Treasurer access follows the approved explicit per-user fund assignment decision", () => {
  assert.match(decision, /Selected: \*\*Option B — Explicit per-user fund assignments\*\*/);
  assert.match(decision, /Unassigned same-tambon funds are denied/);
  assert.match(decision, /Cross-tambon assignment and access are denied/);
  assert.match(spec, /selected Option B, explicit per-user fund assignments/i);
  assert.match(spec, /Same-tambon but unassigned funds are denied/i);
});

test("application fund identity and welfare collection-only boundaries remain explicit", () => {
  assert.match(spec, /no normalized authoritative fund_id/i);
  assert.match(spec, /Same-fund duplicate blocking and cross-fund warnings must not infer/);
  assert.match(spec, /Welfare fund:[\\s\\S]{0,40}Keep collection-only/i);
});

test("Production migration and Edge Function drift evidence is not confused with repository tests", () => {
  assert.match(productionAudit, /20261220120000_v10160_nonforgeable_member_fund_correction/);
  assert.match(productionAudit, /20261220133000_v10163_admin_correction_idempotency/);
  assert.match(productionAudit, /20261220150000_v10165_revoke_legacy_admin_correction_service_role/);
  assert.match(productionAudit, /Production .*v7 is not byte-identical to the repository/);
  assert.match(spec, /Do not assume GitHub changes have reached Production/i);
});
