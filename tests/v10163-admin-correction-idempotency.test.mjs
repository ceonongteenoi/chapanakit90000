import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const migration = await readFile(new URL("../supabase/migrations/20261220133000_v10163_admin_correction_idempotency.sql", import.meta.url), "utf8");
const postgres = await readFile(new URL("./postgres/v10163-admin-correction-idempotency.sql", import.meta.url), "utf8");
const concurrent = await readFile(new URL("./postgres/v10163-admin-correction-concurrent.sql", import.meta.url), "utf8");
const concurrentConflict = await readFile(new URL("./postgres/v10163-admin-correction-conflict-concurrent.sql", import.meta.url), "utf8");
const syncSource = await readFile(new URL("../supabase/functions/v70-sync/index.ts", import.meta.url), "utf8");
const workflow = await readFile(new URL("../.github/workflows/v101-postgres-rls-runtime.yml", import.meta.url), "utf8");

test("V101.63 installs a distinct seven-argument SECURITY DEFINER RPC", () => {
  assert.match(migration, /v67_admin_correct_member_fund_relationship_v2[\s\S]*p_operation_key text[\s\S]*returns jsonb[\s\S]*security definer[\s\S]*set search_path = ''/i);
  assert.match(migration, /grant execute on function public\.v67_admin_correct_member_fund_relationship_v2\(uuid,uuid,uuid,uuid,uuid,text,text\)\s+to authenticated/i);
});

test("canonical payload hash binds every identity field, command version and normalized reason", () => {
  for (const field of ["relationship_id", "expected_member_id", "expected_fund_id", "new_member_id", "new_fund_id", "reason"]) {
    assert.match(migration, new RegExp("'" + field + "'"));
  }
  assert.match(migration, /'version', 1/);
  assert.match(migration, /extensions\.digest\(convert_to\([\s\S]*'sha256'/i);
  assert.match(migration, /nullif\(btrim\(coalesce\(p_reason/i);
});

test("ledger reservation, correction, audit and completion are one transaction", () => {
  assert.match(migration, /insert into public\.v70_sync_operations[\s\S]*on conflict \(user_id, operation_key\) do nothing/i);
  assert.match(migration, /for update[\s\S]*v_existing\.status = 'completed'[\s\S]*return v_existing\.response/i);
  assert.match(migration, /update public\.v70_sync_operations[\s\S]*status = 'completed'[\s\S]*response = v_response/i);
  assert.match(migration, /begin;[\s\S]*commit;/i);
});

test("completed replay precedes stale identity validation and changed payload conflicts", () => {
  assert.ok(migration.indexOf("if v_existing.status = 'completed'") < migration.indexOf("select mf.member_id, mf.fund_id, mf.status"));
  assert.match(migration, /OPERATION_KEY_REUSED_WITH_DIFFERENT_PAYLOAD/);
  assert.match(migration, /OPERATION_PENDING/);
  assert.match(migration, /OPERATION_PREVIOUSLY_FAILED/);
});

test("old non-idempotent RPC is revoked and browser roles cannot access the ledger", () => {
  assert.match(migration, /revoke all on function public\.v67_admin_correct_member_fund_relationship\(uuid,uuid,uuid,uuid,uuid,text\)\s+from public, anon, authenticated/i);
  assert.match(postgres, /has_table_privilege\('authenticated','public\.v70_sync_operations'/i);
  assert.match(postgres, /has_function_privilege\('authenticated',[\s\S]*v67_admin_correct_member_fund_relationship\(uuid,uuid,uuid,uuid,uuid,text\)/i);
});

test("PostgreSQL tests cover replay, payload conflict, rollback and audit uniqueness", () => {
  assert.match(postgres, /same-key replay returned a different response/i);
  assert.match(postgres, /OPERATION_KEY_REUSED_WITH_DIFFERENT_PAYLOAD/);
  assert.match(postgres, /forced_v10163_audit_failure/i);
  assert.match(postgres, /completed ledger row survived failed correction/i);
  assert.match(postgres, /row audit count changed on replay/i);
});

test("concurrent same-key requests assert one ledger reservation and one command audit", () => {
  assert.match(concurrent, /exactly one completed ledger row/i);
  assert.match(concurrent, /more than one command audit event/i);
});


test("concurrency workflow resolves synthetic fixture IDs before switching to RLS-limited authenticated role", () => {
  for (const variable of ["request_sql", "request_a", "request_b"]) {
    const operationKey = variable === "request_sql" ? "v10163-concurrent-key-001" : "v10163-conflict-key-001";
    const line = workflow.split("\n").find((entry) => entry.trimStart().startsWith(variable + "=\"") && entry.includes(operationKey));
    assert.ok(line, `missing workflow command ${variable} for ${operationKey}`);
    const roleIndex = line.indexOf("set local role authenticated");
    assert.ok(roleIndex > 0, `${variable} does not switch to authenticated role`);
    for (const key of ["relationship_id", "old_member_id", "old_fund_id", "new_member_id", "new_fund_id"]) {
      const fixtureIndex = line.indexOf("set_config('test.v10163_" + key + "'");
      assert.ok(fixtureIndex >= 0 && fixtureIndex < roleIndex, `${variable} must resolve ${key} before RLS applies`);
    }
    assert.ok(!line.slice(roleIndex).includes("(select "), `${variable} must not resolve fixture rows after switching to authenticated role`);
  }
});

test("Admin correction reserves a key namespace excluded by generic Sync validation", () => {
  assert.ok(migration.includes("v_operation_key := 'amfc/' || p_operation_key"));
  assert.ok(syncSource.includes("^[A-Za-z0-9._:-]{8,128}$"));
});

test("concurrent changed-payload requests assert one winner and one conflict", () => {
  assert.match(concurrentConflict, /exactly one completed ledger row/i);
  assert.match(concurrentConflict, /more than one command audit event/i);
});
