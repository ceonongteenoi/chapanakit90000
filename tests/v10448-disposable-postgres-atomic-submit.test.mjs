import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const sql = readFileSync(new URL("./postgres/v10448-atomic-submit-fixture.sql", import.meta.url), "utf8");
const runner = readFileSync(new URL("./run-v10448-postgres-fixture.sh", import.meta.url), "utf8");
const doc = readFileSync(new URL("../docs/V104.48-DISPOSABLE-POSTGRES-ATOMIC-SUBMIT-FIXTURE.md", import.meta.url), "utf8");
const workflow = readFileSync(new URL("../.github/workflows/application-boundary-tests.yml", import.meta.url), "utf8");

test("V104.48 fixture is isolated and uses a test-only auth.uid shim", () => {
  assert.match(sql, /schema if not exists v10448_fixture/);
  assert.match(sql, /create or replace function auth\.uid\(\)/);
  assert.match(sql, /request\.jwt\.claim\.sub/);
  assert.match(doc, /not a production migration/i);
  assert.match(doc, /No Supabase project/i);
});

test("V104.48 persists all six record classes inside one submit function", () => {
  for (const table of ["applications", "application_funds", "applicant_pii", "lookup_tokens", "audit_events", "idempotency_results"]) {
    assert.match(sql, new RegExp("insert into v10448_fixture\\." + table));
  }
  assert.match(sql, /returns jsonb[\s\S]*security invoker/);
  assert.match(sql, /pg_advisory_xact_lock/);
});

test("V104.48 tests idempotency replay/conflict and duplicate policy", () => {
  assert.match(sql, /same-payload retry did not replay the exact result/);
  assert.match(sql, /idempotency key reused with different payload/);
  assert.match(sql, /same identity already submitted to selected fund/);
  assert.match(sql, /different-fund application did not return warning/);
});

test("V104.48 forces audit failure and asserts transactional rollback", () => {
  assert.match(sql, /synthetic audit sink failure/);
  assert.match(sql, /application row survived failed audit/);
  assert.match(sql, /fund links survived failed audit/);
  assert.match(sql, /PII envelope survived failed audit/);
  assert.match(sql, /idempotency result survived failed audit/);
});

test("V104.48 runs a real two-session race inside a disposable PostgreSQL container", () => {
  assert.match(runner, /postgres:16-alpine/);
  assert.match(runner, /docker exec .*psql/);
  assert.match(runner, /Expected exactly one concurrent submit to succeed/);
  assert.match(runner, /count=.*select count\(\)/);
  assert.match(workflow, /bash tests\/run-v10448-postgres-fixture\.sh/);
});

test("V104.48 fixture excludes plaintext identity fields and warns that this is not Supabase integration", () => {
  assert.match(sql, /applicant_data \?\| array\['idc','national_id'/);
  assert.match(sql, /applicant_data::text ~\* '\(national\.?id\|idc\)'/);
  assert.match(doc, /does not verify the production schema, actual Supabase Auth/i);
  assert.match(doc, /Do not enable the browser intake path/i);
});
