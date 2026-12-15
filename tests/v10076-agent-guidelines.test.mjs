import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const guidance = readFileSync(new URL("../AGENTS.md", import.meta.url), "utf8");

test("project agent guidance preserves preview-only boundary", () => {
  assert.match(guidance, /Never deploy, promote, merge into the production branch/);
  assert.match(guidance, /Never write, update, delete, or seed real Production records/);
  assert.match(guidance, /Supabase/);
});

test("project agent guidance preserves V98 behavior and V100.75 baseline", () => {
  assert.match(guidance, /v10075-application-authorization-design-preview/);
  assert.match(guidance, /V98 application\/form behavior/);
  assert.match(guidance, /field IDs\/names/);
  assert.match(guidance, /local save path/);
});

test("project agent guidance requires server-side authorization and privacy", () => {
  assert.match(guidance, /Authorization must be enforced server-side/);
  assert.match(guidance, /approvals\.decide/);
  assert.match(guidance, /plain SHA-256/);
  assert.match(guidance, /synthetic in-memory authorization tests/);
});

test("Ponytail limitations and verification expectations are explicit", () => {
  assert.match(guidance, /Hooks are not assumed to be feature-equivalent to Claude Code/);
  assert.match(guidance, /do not rely on hooks as the only safety control/);
  assert.match(guidance, /node --test tests\/v10075-authorization-policy\.test\.mjs/);
  assert.match(guidance, /Never collapse them into a single/);
});
