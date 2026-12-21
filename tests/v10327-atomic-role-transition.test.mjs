import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const fixture = readFileSync(new URL("./postgres/v10327-atomic-role-transition-fixture.sql", import.meta.url), "utf8");
const assertions = readFileSync(new URL("./postgres/v10327-atomic-role-transition-assertions.sql", import.meta.url), "utf8");
const runner = readFileSync(new URL("./postgres/run-v10327-atomic-role-transition.sh", import.meta.url), "utf8");

test("command derives actor from auth.uid and does not accept actor input", () => {
  assert.match(fixture, /v_actor uuid := auth\.uid\(\)/);
  assert.match(fixture, /p_target_id uuid,\s*p_role text,\s*p_active boolean,\s*p_reason text,\s*p_idempotency_key text,\s*p_expected_version integer/s);
  assert.doesNotMatch(fixture, /p_actor_id|p_actor_role/);
});

test("transaction lock and last active Admin guard are present", () => {
  assert.match(fixture, /pg_advisory_xact_lock\(10327, 1\)/);
  assert.match(fixture, /last_active_admin/);
  assert.match(fixture, /v_admin_count <= 1/);
});

test("idempotency binds actor and payload and replays operation", () => {
  assert.match(fixture, /idempotency_key text NOT NULL UNIQUE/);
  assert.match(fixture, /v_existing\.actor_id <> v_actor/);
  assert.match(fixture, /v_existing\.requested_role <> p_role/);
  assert.match(assertions, /idempotency replay failed/);
  assert.match(assertions, /idempotency_conflict/);
});

test("profile mutation, operation result and audit roll back together", () => {
  assert.match(fixture, /app\.v10327_fail_after_update/);
  assert.match(fixture, /INSERT INTO public\.staff_role_operations/);
  assert.match(fixture, /INSERT INTO public\.staff_role_audit/);
  assert.match(assertions, /failure rollback was not atomic/);
});

test("runner uses two independent sessions and asserts exactly one commit", () => {
  assert.match(runner, /psql "\$DATABASE_URL"/);
  assert.match(runner, /concurrent demotion A/);
  assert.match(runner, /concurrent demotion B/);
  assert.match(runner, /Expected exactly one concurrent transition to succeed/);
  assert.match(runner, /active admins=\$ADMIN_COUNT audit rows=\$AUDIT_COUNT/);
});
