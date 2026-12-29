import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const policy = JSON.parse(read("./fixtures/v10451-migration-allowlist.json"));
const inventory = read("../docs/v101-migration-replay-safety-inventory.md");
const workflow = read("../.github/workflows/v101-postgres-rls-runtime.yml");
const doc = read("../docs/V104.51-REVIEWED-MIGRATION-ALLOWLIST.md");

test("V104.51 keeps full Supabase E2E migration approval empty by default", () => {
  assert.equal(policy.status, "postgres_runtime_only_not_supabase_e2e");
  assert.equal(policy.policy, "deny_by_default");
  assert.deepEqual(policy.approved_for_full_supabase_e2e, []);
});

test("V104.51 candidate migrations exist and are already in the reviewed PostgreSQL workflow", () => {
  assert.ok(policy.postgres_runtime_candidate_migrations.length > 0);
  for (const path of policy.postgres_runtime_candidate_migrations) {
    assert.ok(existsSync(new URL("../" + path, import.meta.url)), `missing migration: ${path}`);
    assert.ok(workflow.includes(`"${path}"`), `not in reviewed runtime workflow: ${path}`);
  }
});

test("V104.51 blocks all six known unsafe legacy migrations", () => {
  assert.equal(policy.blocked_migrations.length, 6);
  for (const path of policy.blocked_migrations) {
    assert.ok(inventory.includes(path.replace("supabase/migrations/", "")), `not classified in inventory: ${path}`);
    assert.ok(!policy.postgres_runtime_candidate_migrations.includes(path), `blocked migration allowlisted: ${path}`);
    assert.ok(!policy.approved_for_full_supabase_e2e.includes(path));
  }
  assert.match(doc, /intentionally empty/);
});

test("V104.51 does not mistake the PostgreSQL slice for a Supabase platform stack", () => {
  assert.match(doc, /does not provision GoTrue, PostgREST, Storage, Realtime, or Edge Runtime/);
  assert.match(doc, /No migration is replayed/);
  assert.equal(existsSync(new URL("../supabase/config.toml", import.meta.url)), false);
});
