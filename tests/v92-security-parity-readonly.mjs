import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const sql = readFileSync(
  new URL("../neon/tests/v92_security_parity_inventory.sql", import.meta.url),
  "utf8",
);

// Remove SQL line comments before checking executable statements.
const executable = sql.replace(/--[^\n]*/g, "").trim();
const statements = executable
  .split(";")
  .map((statement) => statement.trim())
  .filter(Boolean);

assert.equal(statements.length, 6, "Expected exactly six catalog diagnostic statements.");

for (const [index, statement] of statements.entries()) {
  assert.match(statement, /^select\b/i, `Statement ${index + 1} must be a SELECT.`);
  assert.doesNotMatch(
    statement,
    /\b(insert|update|delete|merge|create|alter|drop|truncate|grant|revoke|copy|call|do|refresh)\b/i,
    `Statement ${index + 1} contains a write or administrative keyword.`,
  );
}

for (const required of [
  "pg_policies",
  "role_table_grants",
  "pg_get_functiondef",
  "to_regnamespace",
  "v70_sync_operations",
]) {
  assert.ok(sql.includes(required), `Missing required catalog check: ${required}`);
}

console.log("V92 security parity SQL safety checks passed (6 read-only SELECT statements).");
