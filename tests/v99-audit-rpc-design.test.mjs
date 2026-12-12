import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const doc = readFileSync(new URL("../docs/v99-audit-rpc-design.md", import.meta.url), "utf8");

test("documents reuse of the deployed global audit-chain lock and serialization", () => {
  assert.match(doc, /pg_advisory_xact_lock\(hashtext\('v67_audit_chain'\)\)/);
  assert.match(doc, /same SHA-256 serialization contract/);
  assert.match(doc, /different serialization would silently fork the chain/i);
});

test("requires trusted identity, in-transaction authorization, and narrow execution", () => {
  assert.match(doc, /auth\.uid\(\)/);
  assert.match(doc, /inside the database transaction/);
  assert.match(doc, /Revoke default PUBLIC execution/);
  assert.match(doc, /must not use the service-role key/);
});

test("prevents an implicit ID-card reveal grant and premature export activation", () => {
  assert.match(doc, /must honor explicit overrides/);
  assert.match(doc, /must not silently invent a default grant/);
  assert.match(doc, /keep export events disabled or reject them/);
});

test("requires idempotency, rate limiting, concurrency and chain verification", () => {
  assert.match(doc, /idempotency key/);
  assert.match(doc, /rate limits/);
  assert.match(doc, /simultaneous calls/);
  assert.match(doc, /independent verifier/);
});

test("keeps all database activation blocked without isolated integration testing", () => {
  assert.match(doc, /no isolated staging database is available/i);
  assert.match(doc, /source\/docs\/unit-test only/i);
  assert.match(doc, /not deployed and is not wired to the UI/);
});
