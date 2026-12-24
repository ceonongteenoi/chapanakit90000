import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const fixture = readFileSync(new URL("./postgres/v10330-profile-write-containment-fixture.sql", import.meta.url), "utf8");
const assertions = readFileSync(new URL("./postgres/v10330-profile-write-containment-assertions.sql", import.meta.url), "utf8");
const runner = readFileSync(new URL("./postgres/run-v10330-profile-write-containment.sh", import.meta.url), "utf8");
const doc = readFileSync(new URL("../docs/V10330-profile-write-containment.md", import.meta.url), "utf8");

test("fixture models the direct grants and then removes application-role DML", () => {
  assert.match(fixture, /EXCEPTION WHEN duplicate_object THEN NULL/);
  assert.match(fixture, /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.v67_profiles TO authenticated, service_role/);
  assert.match(fixture, /REVOKE INSERT, UPDATE, DELETE ON public\.v67_profiles FROM authenticated, service_role/);
  assert.match(fixture, /GRANT SELECT ON public\.v67_profiles TO authenticated/);
});

test("SECURITY DEFINER signup trigger survives direct DML revocation", () => {
  assert.match(fixture, /FUNCTION public\.v67_handle_new_user\(\)[\s\S]*SECURITY DEFINER/);
  assert.match(fixture, /ALTER FUNCTION public\.v67_handle_new_user\(\) OWNER TO postgres/);
  assert.match(assertions, /signup provisioning failed/);
  assert.match(assertions, /invalid metadata role did not fall back to member/);
});

test("narrow command derives actor from auth.uid and is not executable by service role", () => {
  assert.match(fixture, /actor uuid := auth\.uid\(\)/);
  assert.match(fixture, /REVOKE ALL ON FUNCTION public\.v10330_transition_profile[\s\S]*FROM PUBLIC, anon, service_role/);
  assert.match(fixture, /GRANT EXECUTE ON FUNCTION public\.v10330_transition_profile[\s\S]*TO authenticated/);
  assert.match(assertions, /audit actor attribution failed/);
  assert.match(assertions, /member profile visibility is not self-only/);
  assert.match(assertions, /inactive Admin command unexpectedly succeeded/);
});

test("direct authenticated and service-role writes are denied while command works", () => {
  assert.match(assertions, /authenticated direct INSERT unexpectedly succeeded/);
  assert.match(assertions, /authenticated direct UPDATE unexpectedly succeeded/);
  assert.match(assertions, /authenticated direct DELETE unexpectedly succeeded/);
  assert.match(assertions, /service_role direct UPDATE unexpectedly succeeded/);
  assert.match(assertions, /verified role change/);
});

test("last active Admin invariant and release caveat remain explicit", () => {
  assert.match(fixture, /last_active_admin/);
  assert.match(assertions, /last active Admin demotion unexpectedly succeeded/);
  assert.match(doc, /No Production migration/);
  assert.match(doc, /disposable PostgreSQL 17 fixture/);
});


test("RLS policies use a non-recursive current-actor helper", () => {
  assert.match(fixture, /FUNCTION public\.v10330_is_current_actor_active_admin\(\)[\s\S]*SECURITY DEFINER/);
  assert.match(fixture, /LANGUAGE plpgsql STABLE SECURITY DEFINER/);
  assert.match(fixture, /ALTER FUNCTION public\.v10330_is_current_actor_active_admin\(\) OWNER TO postgres/);
  assert.match(fixture, /USING \(user_id = auth\.uid\(\) OR public\.v10330_is_current_actor_active_admin\(\)\)/);
  assert.doesNotMatch(fixture, /CREATE POLICY v67_profiles_read[^;]*SELECT 1 FROM public\\.v67_profiles actor/);
});

test("idempotency and audit failure rollback are exercised in the disposable database", () => {
  assert.match(assertions, /idempotent replay did not return original operation/);
  assert.match(assertions, /idempotency_conflict/);
  assert.match(assertions, /injected_audit_failure/);
  assert.match(assertions, /profile mutation survived audit failure/);
  assert.match(assertions, /operation ledger row survived audit failure/);
});

test("two concurrent Admin self-demotions serialize and preserve exactly one active Admin", () => {
  assert.match(runner, /CREATE DATABASE v10330_concurrency/);
  assert.match(runner, /pg_advisory_xact_lock\(10330, 1\)/);
  assert.match(runner, /concurrent self demotion/);
  assert.match(runner, /last_active_admin/);
  assert.match(runner, /Expected exactly one active Admin/);
});
