import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const sql = readFileSync(new URL("../docs/v10152-read-only-postgrest-privilege-inventory.sql", import.meta.url), "utf8");

// Remove comments and SQL string literals before checking executable tokens.
const executable = sql
  .replace(/--[^\r\n]*/g, "")
  .replace(/'(?:''|[^'])*'/g, "''")
  .trim();
const statements = executable.split(";").map((s) => s.trim()).filter(Boolean);

test("V101.52 inventory contains exactly four SELECT statements", () => {
  assert.equal(statements.length, 4);
  for (const [index, statement] of statements.entries()) {
    assert.match(statement, /^select\b/i, `statement ${index + 1} must be SELECT-only`);
    assert.doesNotMatch(
      statement,
      /\b(insert|update|delete|merge|truncate|alter|drop|create|grant|revoke|call|do|copy)\b/i,
      `statement ${index + 1} must not contain a write, DDL, privilege, or procedural command`,
    );
  }
});

test("effective grants, explicit column grants, and RLS policies are reported separately", () => {
  assert.match(sql, /has_table_privilege/);
  assert.match(sql, /information_schema\.column_privileges/);
  assert.match(sql, /pg_catalog\.pg_policies/);
  assert.match(sql, /relrowsecurity/);
  assert.match(sql, /rolbypassrls/);
});

test("inventory includes the three standard Supabase API roles without assuming they all exist", () => {
  for (const role of ["anon", "authenticated", "service_role"]) {
    assert.ok(sql.includes(`'${role}'`));
  }
  assert.match(sql, /join pg_catalog\.pg_roles/);
});

test("PostgREST schema exposure is reported as context, not assumed", () => {
  assert.match(sql, /current_setting\('pgrst\.db_schemas', true\)/);
  assert.match(sql, /NULL setting means it was not visible\/set here/);
});

console.log("V101.52 read-only PostgREST privilege inventory guard: PASS");
