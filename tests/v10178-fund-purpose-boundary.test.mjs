import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");
const [sql, design, workflow] = await Promise.all([
  read("tests/postgres/v10178-fund-purpose-boundary.sql"),
  read("docs/V10178-disposable-fund-purpose-prototype.md"),
  read(".github/workflows/v101-postgres-rls-runtime.yml"),
]);

test("prototype is isolated and uses no Production tables or fund mapping", () => {
  assert.match(sql, /create schema v10178_fixture/);
  assert.match(sql, /begin;[\s\S]*rollback;/);
  assert.doesNotMatch(sql, /public\.v67_|auth\.users|supabase\.co/i);
  assert.match(design, /No actual F1–F5 mapping is assumed/);
});

test("purpose vocabulary fails closed and inactive funds are rejected", () => {
  assert.match(sql, /default 'unclassified'/);
  assert.match(sql, /'membership','collection_only','unclassified'/);
  assert.match(sql, /v_purpose is distinct from 'membership'/);
  assert.match(sql, /v_active is distinct from true/);
});

test("membership relationships, payments, claims, and applications share the purpose gate", () => {
  assert.match(sql, /create trigger guard_member_fund/);
  assert.match(sql, /create trigger guard_member_payment/);
  assert.match(sql, /create trigger guard_claim/);
  assert.match(sql, /create trigger guard_application/);
  assert.match(sql, /jsonb_array_elements\(new\.applicant_data->'funds'\)/);
});

test("collection-only fund retains a separate fund-level collection path", () => {
  assert.match(sql, /create table v10178_fixture\.fund_collections/);
  assert.match(sql, /SYN-WELFARE/);
  assert.match(sql, /fund_collections values \('COL-1','SYN-WELFARE'\)/);
});

test("negative tests cover unclassified, unknown, inactive, malformed, and no-link cases", () => {
  for (const phrase of [
    "SYN-WELFARE",
    "SYN-UNKNOWN",
    "DOES-NOT-EXIST",
    "SYN-INACTIVE",
    "APP-MALFORMED",
    "APP-UNKNOWN",
    "PAY-NOLINK",
  ]) assert.ok(sql.includes(phrase), phrase);
});

test("Admin-like and Registrar-like roles cannot bypass the purpose trigger with direct table grants", () => {
  assert.match(sql, /create role v10178_admin nologin/);
  assert.match(sql, /create role v10178_registrar nologin/);
  assert.match(sql, /grant insert on v10178_fixture\.member_funds/);
  assert.match(sql, /set local role v10178_admin/);
  assert.match(sql, /set local role v10178_registrar/);
  assert.match(sql, /Admin-like role bypassed collection-only purpose/);
  assert.match(sql, /Registrar-like role bypassed collection-only purpose/);
  assert.match(sql, /COL-ADMIN/);
  assert.match(sql, /COL-REG/);
});

test("prototype documents unresolved historical eligibility and is not represented as Production enforcement", () => {
  assert.match(design, /not an integration test of the current Supabase tables/i);
  assert.match(design, /historical payment\/claim eligibility decision/i);
  assert.match(workflow, /tests\/postgres\/\*\*/);
});
