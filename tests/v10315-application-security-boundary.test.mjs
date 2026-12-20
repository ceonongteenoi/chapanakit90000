import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const [fixture, security] = await Promise.all([
  readFile(new URL("tests/postgres/v10313-application-atomic-command.sql", root), "utf8"),
  readFile(new URL("tests/postgres/v10315-application-security-boundary.sql", root), "utf8"),
]);

test("command derives actor from auth.uid and accepts no authority-bearing actor/role/fund input", () => {
  assert.match(fixture, /v_actor uuid := auth\.uid\(\)/);
  assert.match(security, /pg_get_function_arguments/);
  assert.match(security, /caller-supplied actor, role, or fund authority/);
});

test("fixture denies direct access to application and command side-effect tables", () => {
  assert.match(fixture, /revoke all on all tables in schema v10313_fixture from public, authenticated/);
  assert.match(security, /has_table_privilege\('authenticated','v10313_fixture\.commands','SELECT'\)/);
  assert.match(security, /v10313_fixture\.history/);
  assert.match(security, /v10313_fixture\.audit/);
  assert.match(security, /v10313_fixture\.outbox/);
});

test("command is a pinned SECURITY DEFINER function with narrow execution grant", () => {
  assert.match(fixture, /language plpgsql\s+security definer\s+set search_path = ''/);
  assert.match(fixture, /revoke all on function v10313_fixture\.submit_application/);
  assert.match(security, /prosecdef/);
  assert.match(security, /search_path is not pinned to empty/);
});

test("test shim limitation is explicit; forged JWT claims are not claimed as tested", () => {
  assert.match(security, /cannot prove JWT signature validation/);
  assert.match(security, /Never interpret this as/);
});
