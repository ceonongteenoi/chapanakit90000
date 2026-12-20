import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");
const [sql, design] = await Promise.all([
  read("tests/postgres/v10313-application-atomic-command.sql"),
  read("docs/V10312-application-atomic-transaction-and-command-design.md"),
]);

test("V103.13 is a disposable fixture and tears down its schema", () => {
  assert.match(sql, /V103\.13 disposable application command transaction prototype/);
  assert.match(sql, /create schema v10313_fixture/);
  assert.match(sql, /drop schema v10313_fixture cascade/);
  assert.match(sql, /auth\.uid\(\)/);
  assert.match(sql, /security definer[\s\S]*set search_path = ''/i);
});

test("command ledger is actor-keyed, payload-bound and not directly readable", () => {
  assert.match(sql, /unique\(actor_id,operation_key\)/);
  assert.match(sql, /payload_hash text not null/);
  assert.match(sql, /idempotency_key_payload_conflict/);
  assert.match(sql, /revoke all on all tables in schema v10313_fixture from public, authenticated/);
  assert.match(sql, /same-key replay created duplicate history\/audit\/outbox effects/);
});

test("application writes use optimistic concurrency and exact fund eligibility", () => {
  assert.match(sql, /for update/);
  assert.match(sql, /application_version_conflict/);
  assert.match(sql, /application_fund_not_eligible/);
  assert.match(sql, /same_fund_application_duplicate/);
  assert.match(sql, /other_fund_relationship_exists/);
});

test("application, history, audit, outbox and command result share rollback boundary", () => {
  assert.match(sql, /insert into v10313_fixture\.history/);
  assert.match(sql, /insert into v10313_fixture\.audit/);
  assert.match(sql, /insert into v10313_fixture\.outbox/);
  assert.match(sql, /synthetic_failure_after_history/);
  assert.match(sql, /partial command effects survived rollback/);
});

test("design records that the prototype is not a production or full concurrency proof", () => {
  assert.match(design, /one PostgreSQL transaction/i);
  assert.match(design, /disposable PostgreSQL prototype/i);
  assert.match(design, /No Production query/i);
});
