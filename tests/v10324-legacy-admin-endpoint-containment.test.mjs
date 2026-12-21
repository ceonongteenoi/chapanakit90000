import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const doc = readFileSync(new URL("../docs/V10324-legacy-admin-endpoint-containment.md", import.meta.url), "utf8");

test("both deployed legacy endpoints and their authority split are explicit", () => {
  assert.match(doc, /admin-users/);
  assert.match(doc, /staff-admin/);
  assert.match(doc, /app_metadata/);
  assert.match(doc, /v67_profiles/);
  assert.match(doc, /stale Auth/);
});

test("exact deployed source capture is a hard prerequisite", () => {
  assert.match(doc, /Mandatory source-capture gate/);
  assert.match(doc, /exact currently deployed source/);
  assert.match(doc, /If exact source cannot be recovered, stop/);
  assert.match(doc, /not tracked in the repository/);
});

test("absence of frontend references is not treated as proof of no callers", () => {
  assert.match(doc, /Caller inventory gate/);
  assert.match(doc, /scheduled jobs, external scripts, integrations/);
  assert.match(doc, /invocation telemetry is unavailable, caller absence is unproven/);
});

test("canonical profile is the only staff authority and uncertainty denies", () => {
  assert.match(doc, /verified bearer token -> verified Auth user UUID -> exactly one active v67_profiles row -> canonical app_role == admin/);
  assert.match(doc, /never authorize from `app_metadata.app_role`/);
  assert.match(doc, /fail closed/);
});

test("adversarial tests cover stale claims, downgrade, spoofing and deletion", () => {
  for (const phrase of [
    "active Registrar with stale",
    "active Member with stale",
    "previously Admin user downgraded to Registrar",
    "conflicting client-supplied actor UUID or role",
    "unauthorized attempts to invoke Auth Admin deletion",
    "audit actor must be the verified caller UUID"
  ]) assert.ok(doc.includes(phrase), phrase);
});

test("JWT platform verification is not changed blindly", () => {
  assert.match(doc, /Do not blindly change `verify_jwt`/);
  assert.match(doc, /handler-level token validation/);
});

test("no rollout gate is falsely marked complete and no Production changes are claimed", () => {
  for (const gate of ["A — Exact source", "B — Caller inventory", "C — Implementation", "D — Adversarial tests", "E — Compatibility", "F — Production rollout"]) assert.ok(doc.includes(gate));
  assert.match(doc, /Not approved/);
  assert.match(doc, /No live Supabase reads or writes were performed/);
  assert.match(doc, /No PR was opened/);
});
