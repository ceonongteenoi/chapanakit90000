import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const doc = readFileSync(new URL("../docs/V10326-atomic-staff-role-transition.md", import.meta.url), "utf8");

test("actor and role authority are server-derived from canonical profile", () => {
  assert.match(doc, /verified session `auth\.uid\(\)` is the only actor identity/);
  assert.match(doc, /`v67_profiles` is the canonical source/);
  assert.match(doc, /Never accept actor UUID, actor role, capabilities, or fund scope from request JSON/);
  assert.match(doc, /JWT claims and Auth `app_metadata`.*not an authorization fallback/);
});

test("all role writers share the roster transaction lock and preserve last Admin", () => {
  assert.match(doc, /same global transaction-scoped Admin-roster advisory lock/);
  assert.match(doc, /every role\/active-state writer/);
  assert.match(doc, /fewer than one active Admin/);
  assert.match(doc, /Promotion uses the same roster lock/);
});

test("idempotency binds actor and canonical payload", () => {
  assert.match(doc, /Same actor \+ same key \+ same payload/);
  assert.match(doc, /same key with different actor or payload is rejected/);
  assert.match(doc, /hash the canonical request payload server-side/);
});

test("profile mutation, operation result and audit are atomic", () => {
  assert.match(doc, /same transaction/);
  assert.match(doc, /Any exception rolls back the profile mutation, idempotency result, and audit together/);
  assert.match(doc, /Failure injection after profile update but before audit/);
});

test("Auth synchronization occurs after commit and cannot restore authority", () => {
  assert.match(doc, /Post-commit session synchronization/);
  assert.match(doc, /metadata-sync failure must never restore old authority/);
  assert.match(doc, /stale JWT must fail authorization against the canonical profile/);
});

test("deployed writers, grants and release gates must be verified before implementation", () => {
  assert.match(doc, /all deployed writers/);
  assert.match(doc, /direct table DML/);
  assert.match(doc, /revoke PUBLIC\/anon execution/);
  assert.match(doc, /explicit approval before Production/);
  assert.match(doc, /no SQL migration\/function\/trigger/);
});
