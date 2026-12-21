import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const sql = readFileSync(new URL("./postgres/v10325-last-admin-fixture.sql", import.meta.url), "utf8");
const runner = readFileSync(new URL("./run-v10325-last-admin-concurrency.sh", import.meta.url), "utf8");

test("disposable fixture serializes every demotion with one transaction advisory lock", () => {
  assert.match(sql, /pg_advisory_xact_lock\(10325, 1\)/);
  assert.match(sql, /count\(\*\)::integer/);
  assert.match(sql, /last active admin cannot be demoted/);
  assert.match(sql, /FOR UPDATE/);
});

test("two independent psql sessions race and assert exactly one success", () => {
  assert.match(runner, /psql .*demote_admin/);
  assert.match(runner, /\$pid_a/);
  assert.match(runner, /\$pid_b/);
  assert.match(runner, /Expected exactly one concurrent demotion to succeed/);
  assert.match(runner, /Sole active Admin demotion unexpectedly succeeded/);
  assert.match(runner, /Invariant broken after sole-Admin attempt/);
});
