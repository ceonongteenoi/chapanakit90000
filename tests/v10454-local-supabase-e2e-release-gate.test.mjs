import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const policy = JSON.parse(read("./fixtures/v10451-migration-allowlist.json"));
const gate = read("../docs/V104.54-LOCAL-SUPABASE-E2E-RELEASE-GATE.md");
const edge = read("../supabase/functions/application-submit/index.ts");
const postgresRunner = read("./run-v10448-postgres-fixture.sh");

test("V104.54 keeps full Supabase E2E migration approval empty and deny-by-default", () => {
  assert.equal(policy.status, "postgres_runtime_only_not_supabase_e2e");
  assert.equal(policy.policy, "deny_by_default");
  assert.deepEqual(policy.approved_for_full_supabase_e2e, []);
  assert.equal(policy.blocked_migrations.length, 6);
  assert.match(gate, /do not use the full migration directory as an implicit allowlist/i);
});

test("V104.54 does not mistake PostgreSQL-only coverage for Supabase platform coverage", () => {
  assert.match(postgresRunner, /postgres:16-alpine/);
  assert.doesNotMatch(postgresRunner, /supabase start|supabase db reset|supabase functions serve/);
  assert.match(gate, /not GoTrue, PostgREST, Storage, Realtime, API gateway, or Edge Runtime/i);
});

test("V104.54 preserves the fail-closed endpoint and does not bootstrap local or hosted services", () => {
  assert.equal(existsSync(new URL("../supabase/config.toml", import.meta.url)), false);
  assert.match(edge, /return reply\(503,/);
  assert.match(edge, /secure_submission_unavailable/);
  assert.doesNotMatch(edge, /createClient|auth\.getUser|\.rpc\(/);
  assert.match(gate, /No Production or Preview deployment/i);
  assert.match(gate, /No Supabase stack is started/i);
});
