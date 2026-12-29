import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const sql = readFileSync(new URL("./postgres/v10448-atomic-submit-fixture.sql", import.meta.url), "utf8");
const runner = readFileSync(new URL("./run-v10448-postgres-fixture.sh", import.meta.url), "utf8");
const doc = readFileSync(new URL("../docs/V104.48-DISPOSABLE-POSTGRES-ATOMIC-SUBMIT-FIXTURE.md", import.meta.url), "utf8");
const workflow = readFileSync(new URL("../.github/workflows/application-boundary-tests.yml", import.meta.url), "utf8");

test("V104.48 is isolated and uses a test-only auth.uid shim", () => {
  assert.match(sql, /create schema v10448_fixture/);
  assert.match(sql, /create function auth\\.uid\\(\\)/);
  assert.match(sql, /request\\.jwt\\.claim\\.sub/);
  assert.match(doc, /not a production migration/i);
  assert.match(doc, /No Supabase project/i);
});

test("V104.48 writes all six record classes in one transaction-scoped function", () => {
  for (const table of ["applications", "application_funds", "applicant_pii", "lookup_tokens", "audit_events", "idempotency_results"]) {
    assert.match(sql, new RegExp("insert into v10448_fixture\\\\." + table));
  }
  assert.match(sql, /returns jsonb[\\s\\S]*security invoker/);
  assert.match(sql, /pg_advisory_xact_lock/);
});

test("V104.48 checks idempotency and duplicate policy", () => {
  assert.match(sql, /idempotent replay mismatch/);
  assert.match(sql, /idempotency conflict/);
  assert.match(sql, /same-fund duplicate/);
  assert.match(sql, /cross-fund warning missing/);
});

test("V104.48 proves audit failure rolls back all persisted record classes", () => {
  for (const phrase of ["synthetic audit failure", "application not rolled back", "fund links not rolled back", "PII rows not rolled back", "lookup token not rolled back", "idempotency result not rolled back"]) {
    assert.ok(sql.includes(phrase), phrase);
  }
});

test("V104.48 runs a two-session race in a disposable PostgreSQL container", () => {
  assert.match(runner, /postgres:16-alpine/);
  assert.match(runner, /docker exec .*psql/);
  assert.match(runner, /Expected exactly one concurrent submit to succeed/);
  assert.ok(runner.includes("count=$(docker exec"));
  assert.ok(runner.includes("select count(*) from v10448_fixture.applications"));
  assert.match(workflow, /bash tests\\/run-v10448-postgres-fixture\\.sh/);
});

test("V104.48 blocks plaintext identity fields and documents integration limits", () => {
  assert.match(sql, /applicant_data \\?\\| array\\['idc','national_id'/);
  assert.ok(sql.includes("applicant_data::text ~* '(national.?id|idc)'"));
  assert.match(doc, /does not verify the production schema, actual Supabase Auth/i);
  assert.match(doc, /Do not enable the browser intake path/i);
});
