import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const inventory = JSON.parse(read("./fixtures/v10455-migration-dependency-inventory.json"));
const report = read("../docs/V104.55-MIGRATION-DEPENDENCY-INVENTORY.md");

test("V104.55 reviews all 13 PostgreSQL runtime candidates without approving Supabase replay", () => {
  assert.equal(inventory.version, "V104.55");
  assert.equal(inventory.reviewed_candidate_count, 13);
  assert.equal(inventory.classifications.length, 13);
  assert.deepEqual(inventory.approved_for_full_supabase_e2e, []);
  assert.match(report, /not a safe replay list/i);
});

test("V104.55 flags data migrations and the legacy national-ID submission path", () => {
  const byPath = new Map(inventory.classifications.map(item => [item.path, item]));
  assert.equal(byPath.get("supabase/migrations/20261129150434_v67_core_schema_and_rls.sql").classification, "platform_dependent_seed_dml");
  assert.equal(byPath.get("supabase/migrations/20261223140000_v10366_application_fund_links.sql").classification, "data_backfill");
  assert.equal(byPath.get("supabase/migrations/20261223150000_v10367_document_fund_scope.sql").classification, "data_backfill_ordered");
  const legacySubmit = byPath.get("supabase/migrations/20261224120000_v10369_application_submit_api.sql");
  assert.equal(legacySubmit.classification, "data_dependent_security_blocker");
  assert.ok(legacySubmit.security_flags.some(flag => flag.includes("national ID")));
});

test("V104.55 inventory covers the exact reviewed migration files", () => {
  for (const item of inventory.classifications) {
    const sql = read("../" + item.path.replace(/^supabase\//, "../supabase/").replace(/^\.\.\//, ""));
    assert.ok(sql.length > 0, item.path);
  }
  assert.match(report, /No SQL was executed/i);
  assert.match(report, /allowlist remains empty/i);
});
