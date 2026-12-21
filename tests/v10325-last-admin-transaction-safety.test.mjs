import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const doc = readFileSync(new URL("../docs/V10325-last-admin-transaction-safety.md", import.meta.url), "utf8");

test("last-active-Admin invariant is canonical and transactional", () => {
  assert.match(doc, /count\(active v67_profiles where app_role = 'admin'\) >= 1/);
  assert.match(doc, /same PostgreSQL transaction/);
  assert.match(doc, /browser-side count.*not sufficient/i);
});

test("one shared roster lock prevents disjoint-row demotion races", () => {
  assert.match(doc, /pg_advisory_xact_lock/);
  assert.match(doc, /same lock namespace and key/);
  assert.match(doc, /Acquire the roster lock before target-row locks and before counting/);
  assert.match(doc, /target-row lock alone is insufficient/);
});

test("all state-changing paths must share the lock and network calls stay outside it", () => {
  assert.match(doc, /Every command that can promote, demote, or deactivate an Admin must acquire the same lock/);
  assert.match(doc, /do not call Auth Admin APIs or network services while holding the lock/);
  assert.match(doc, /alternate Edge Function writers/);
});

test("concurrency matrix covers two-admin race, single-admin denial, promotions and replay", () => {
  for (const phrase of [
    "Demote Admin A and deactivate Admin B",
    "Both rejected; final count is 1",
    "Demote A and promote C",
    "Two separate demotions",
    "Idempotent replay"
  ]) assert.ok(doc.includes(phrase), phrase);
  assert.match(doc, /independent database sessions/);
});

test("authorization and audit actor are canonical, never caller supplied", () => {
  assert.match(doc, /verified actor UUID/);
  assert.match(doc, /no JWT role claim or client-supplied role/);
  assert.match(doc, /Audit actor is derived from the verified session/);
});

test("production changes and release actions remain blocked pending explicit approval", () => {
  assert.match(doc, /no migration, SQL function, trigger, RLS policy/);
  assert.match(doc, /No PR, Preview, Merge, or Deploy/);
});
