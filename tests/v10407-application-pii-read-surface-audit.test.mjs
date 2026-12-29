import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");

test("V104.07 inventory remains anchored to the actual legacy PII surfaces", async () => {
  const source = await read("index.html");
  const doc = await read("docs/V10407-application-pii-read-surface-audit.md");

  assert.doesNotMatch(source, /v67_applications:'[^']*applicant_data/);
  assert.doesNotMatch(source, /data:a\.applicant_data\|\|\{\}/);
  assert.match(source, /localStorage\.setItem\(KEY,JSON\.stringify\(S\)\)/);
  assert.match(source, /function undoPush\(label\)\{undoStack\.push\(\{label,d:clone\(\{members:S\.members,apps:S\.apps/);
  assert.match(source, /function saveApp\(status\)/);
  assert.match(source, /if\(SB\.cfg\.legacyKvDisabled\)/);

  for (const term of [
    "Generic normalized loader", "Adapter mapping", "Local persistence",
    "Undo history", "Application intake", "Legacy application UI",
    "Legacy KV", "Dashboard and global counters", "Search",
    "Print/export", "Release gates",
  ]) assert.ok(doc.includes(term), "audit missing: " + term);
});

test("V104.06 audited inbox remains isolated from broad applicant payload access", async () => {
  const page = await read("supabase/functions/_shared/audited-applications-page.mjs");
  assert.match(page, /integration\.list\(/);
  assert.match(page, /integration\.review\(/);
  assert.match(page, /textContent/);
  assert.doesNotMatch(page, /applicant_data|localStorage|sessionStorage|\/rest\/v1\/kv|service_role|sb_secret_/);
});
