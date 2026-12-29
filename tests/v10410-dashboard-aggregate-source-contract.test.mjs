import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../supabase/migrations/20261229100000_v10410_audited_dashboard_aggregate_rpc.sql", import.meta.url), "utf8");
const fixture = await readFile(new URL("./postgres/v10410-audited-dashboard-aggregate.sql", import.meta.url), "utf8");
const doc = await readFile(new URL("../docs/V10410-audited-dashboard-aggregate-rpc.md", import.meta.url), "utf8");

test("V104.10 aggregate RPC uses canonical auth, scope, status, and month semantics", () => {
  assert.match(migration, /auth\.uid\(\)/);
  assert.match(migration, /from public\.v67_profiles[\s\S]*for share/i);
  assert.match(migration, /private\.v67_has_permission\('applications\.read'\)/);
  assert.match(migration, /v_role = 'admin'/);
  assert.match(migration, /v_role = 'registrar'/);
  assert.match(migration, /a\.status = 'submitted'/);
  assert.match(migration, /a\.status = 'under_review'/);
  assert.match(migration, /a\.created_at >= v_month_start and a\.created_at < v_month_end/);
  assert.match(migration, /public\.v67_tambons/);
});

test("V104.10 never reads applicant_data or returns per-application fields", () => {
  const executableMigration = migration.replace(/--[^\\r\\n]*/g, "");
  assert.doesNotMatch(executableMigration, /applicant_data|application_no|applicant_member_id/);
  assert.match(migration, /'byTambon'/);
  assert.match(migration, /'tambonId'/);
  assert.match(migration, /'tambonName'/);
  assert.match(migration, /revoke all on function public\.v10410_read_dashboard_aggregate/);
  assert.match(migration, /grant execute on function public\.v10410_read_dashboard_aggregate[\s\S]*to authenticated/);
});

test("V104.10 disposable fixture covers roles, replay, timezone and PII-free output", () => {
  for (const phrase of [
    "Admin aggregate should be allowed",
    "Registrar must not widen tambon scope",
    "Registrar false override must be denied",
    "Treasurer must be denied",
    "Executive must be denied",
    "Auditor must be denied",
    "Replay must re-authorize current Registrar assignment",
    "Asia/Bangkok January",
    "UTC January",
    "Aggregate response leaked applicant or per-application data",
    "Invalid timezone must be denied",
  ]) assert.ok(fixture.includes(phrase), "missing fixture assertion: " + phrase);
  assert.match(doc, /No Supabase connection/);
});
