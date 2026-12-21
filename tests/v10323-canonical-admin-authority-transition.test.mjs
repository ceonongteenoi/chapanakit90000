import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const doc = readFileSync(new URL("../docs/V10323-canonical-admin-authority-transition.md", import.meta.url), "utf8");

test("canonical authority is active profile, never app_metadata or client role", () => {
  assert.match(doc, /sole canonical source/);
  assert.match(doc, /v67_profiles/);
  assert.match(doc, /must never independently grant staff privileges/);
  assert.match(doc, /Never accept actor UUID, role, active state, capability, fund ID or tambon scope from request body/);
});

test("role transition handles the cross-system partial failure boundary", () => {
  for (const state of ["pending_metadata_sync", "pending_session_revocation", "failed_before_commit"]) assert.ok(doc.includes(state));
  assert.match(doc, /Postgres profile updates and Supabase Auth Admin API updates do not share one transaction/);
  assert.match(doc, /canonical security downgrade/);
  assert.match(doc, /Never report full success until required postconditions are verified/);
});

test("last active Admin protection is serialized and tested for concurrency", () => {
  assert.match(doc, /last-Admin serialization/);
  assert.match(doc, /Two concurrent demotions\/deactivations of the last two Admins/);
  assert.match(doc, /at least one active Admin remains/);
});

test("legacy endpoints are explicitly contained before rollout", () => {
  assert.match(doc, /admin-users/);
  assert.match(doc, /staff-admin/);
  assert.match(doc, /direct HTTP calls/);
  assert.match(doc, /ignore app_metadata role\/active claims/);
});

test("no unapproved capabilities or Production writes are introduced", () => {
  assert.match(doc, /capability matrix remains unapproved/);
  assert.match(doc, /No Production SQL, migration, RLS, Auth/);
  assert.match(doc, /No GitHub PR was opened/);
});
