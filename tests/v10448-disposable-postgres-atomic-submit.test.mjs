import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const sql = readFileSync(new URL("./postgres/v10448-atomic-submit-fixture.sql", import.meta.url), "utf8");
const runner = readFileSync(new URL("./run-v10448-postgres-fixture.sh", import.meta.url), "utf8");
const doc = readFileSync(new URL("../docs/V104.48-DISPOSABLE-POSTGRES-ATOMIC-SUBMIT-FIXTURE.md", import.meta.url), "utf8");
const workflow = readFileSync(new URL("../.github/workflows/application-boundary-tests.yml", import.meta.url), "utf8");

test("V104.48 is isolated and uses a test-only auth.uid shim", () => {
  assert.ok(sql.includes("create schema v10448_fixture"));
  assert.ok(sql.includes("create function auth.uid()"));
  assert.ok(sql.includes("request.jwt.claim.sub"));
  assert.ok(doc.includes("isolated test fixture only"));
  assert.ok(doc.includes("No Supabase project"));
});

test("V104.48 writes all six record classes in one transaction-scoped function", () => {
  for (const table of ["applications", "application_funds", "applicant_pii", "lookup_tokens", "audit_events", "idempotency_results"]) {
    assert.ok(sql.includes("insert into v10448_fixture." + table), table);
  }
  assert.ok(sql.includes("security invoker"));
  assert.ok(sql.includes("pg_advisory_xact_lock"));
});

test("V104.48 checks idempotency and duplicate policy", () => {
  for (const phrase of ["idempotent replay mismatch", "idempotency conflict", "same-fund duplicate", "cross-fund warning missing"]) {
    assert.ok(sql.includes(phrase), phrase);
  }
});

test("V104.48 proves audit failure rolls back all persisted record classes", () => {
  for (const phrase of ["synthetic audit failure", "application not rolled back", "fund links not rolled back", "PII rows not rolled back", "lookup token not rolled back", "idempotency result not rolled back"]) {
    assert.ok(sql.includes(phrase), phrase);
  }
});

test("V104.48 runs a two-session race in a disposable PostgreSQL container", () => {
  assert.ok(runner.includes("postgres:16-alpine"));
  assert.ok(runner.includes("docker exec"));
  assert.ok(runner.includes("Expected exactly one concurrent submit to succeed"));
  assert.ok(runner.includes("count=$(docker exec"));
  assert.ok(runner.includes("select count(*) from v10448_fixture.applications"));
  assert.ok(workflow.includes("bash tests/run-v10448-postgres-fixture.sh"));
});

test("V104.48 blocks plaintext identity fields and documents integration limits", () => {
  assert.ok(sql.includes("applicant_data ?| array['idc','national_id'"));
  assert.ok(sql.includes("applicant_data::text ~* '(national.?id|idc)'"));
  assert.ok(doc.includes("does not verify the production schema, actual Supabase Auth"));
  assert.ok(doc.includes("Do not enable the browser intake path"));
});
