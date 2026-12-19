import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");
const [sql, workflow, gate] = await Promise.all([
  read("tests/postgres/v10191-pii-read-audit-atomic.sql"),
  read(".github/workflows/v101-postgres-rls-runtime.yml"),
  read("docs/P2-PII-READ-AUDIT-GATE.md"),
]);

test("PII read prototype is wired only into disposable PostgreSQL runtime", () => {
  assert.match(workflow, /Verify disposable atomic PII read-and-audit transaction prototype/);
  assert.match(workflow, /tests\/postgres\/v10191-pii-read-audit-atomic\.sql/);
  assert.match(sql, /V101\.91 disposable PII_READ transaction prototype/);
  assert.match(sql, /rollback;/i);
});

test("prototype derives actor from auth.uid and enforces active Admin or scoped Registrar", () => {
  assert.match(sql, /v_actor uuid := auth\.uid\(\)/);
  assert.match(sql, /v_active is distinct from true/);
  assert.match(sql, /v_role <> 'admin'/);
  assert.match(sql, /v_role <> 'registrar'/);
  assert.match(sql, /applications\.read/);
  assert.match(sql, /a\.tambon_id=v_tambon/);
});

test("PII_READ audit append shares transaction and existing chain lock/hash namespace", () => {
  assert.match(sql, /pg_advisory_xact_lock\(hashtext\('v67_audit_chain'\)\)/);
  assert.match(sql, /'PII_READ','application'/);
  assert.match(sql, /extensions\.digest/);
  assert.match(sql, /insert into v10191_fixture\.audit_events/);
  assert.match(sql, /synthetic_audit_append_failure/);
});

test("audit metadata is fixed and excludes applicant data and sensitive values", () => {
  assert.match(sql, /'schema_version',1,'purpose','application_review'/);
  assert.match(sql, /PII value leaked into audit metadata/);
  assert.match(sql, /SYNTHETIC-SECRET/);
  assert.match(sql, /SYNTHETIC-SIGNATURE/);
});

test("prototype documents that it is not Production or real JWT/PostgREST proof", () => {
  assert.match(sql, /NOT a Supabase JWT\/PostgREST integration test/);
  assert.match(gate, /disposable Supabase integration test/i);
  assert.match(gate, /keep the PII review endpoint disabled/i);
});
