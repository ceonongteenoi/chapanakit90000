import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const [sql, runner] = await Promise.all([
  readFile(new URL("tests/postgres/v10313-application-atomic-command.sql", root), "utf8"),
  readFile(new URL("tests/run-v10314-application-concurrency.sh", root), "utf8"),
]);

test("fixture exposes only a bounded test pause after identity/fund lock", () => {
  assert.match(sql, /p_hold_seconds integer default 0/);
  assert.match(sql, /p_hold_seconds > 0 then perform pg_sleep\(p_hold_seconds\)/);
  assert.match(sql, /p_hold_seconds > 10/);
});

test("same actor and operation key are exercised concurrently", () => {
  assert.match(runner, /same-key-concurrent/);
  assert.match(runner, /call_submit .* 2/);
  assert.match(runner, /same-key race produced duplicate side effects/);
});

test("different actors and keys race on the same identity/fund pair", () => {
  assert.match(runner, /identity-race-a01/);
  assert.match(runner, /identity-race-b01/);
  assert.match(runner, /same_fund_application_duplicate/);
  assert.match(runner, /concurrent same-fund identity submissions were not serialized/);
});

test("runner requires an isolated disposable database and cleans its fixture", () => {
  assert.match(runner, /DATABASE_URL/);
  assert.match(runner, /drop schema if exists v10313_fixture cascade/);
  assert.match(runner, /trap cleanup EXIT/);
});
