import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../index.html", import.meta.url), "utf8");
const doc = await readFile(new URL("../docs/V10408-dashboard-search-pii-consumer-audit.md", import.meta.url), "utf8");

test("V104.08 pins dashboard consumers that still depend on the legacy application collection", () => {
  assert.match(source, /V\.dashboard=function\(\)[\s\S]{0,5000}S\.apps\.filter\(a=>a\.status==='pending'\)/);
  assert.match(source, /S\.apps\.filter\(a=>a\.channel===k\)/);
  assert.match(source, /S\.apps\.slice\(\)\.sort\(/);
  assert.match(source, /S\.apps\.filter\(a=>a\.data&&a\.data\.tambon===name/);
});

test("V104.08 pins local application search exposure and requires server-side migration", () => {
  assert.match(source, /x\.data&&x\.data\.idc,x\.data&&x\.data\.phone/);
  assert.match(source, /S\.apps\.filter\(a=>\(a\.no\+who\(a\)\+a\.data\.idc\)/);
  const normalizedDoc = doc.toLowerCase();
  for (const item of [
    "Dashboard KPI", "Dashboard latest applications", "Executive center",
    "Application filter/search", "Global command palette",
    "audited aggregate DTO", "bounded audited application-search endpoint",
    "do not silently fall back to", "canonical application tambon_id",
  ]) assert.ok(normalizedDoc.includes(item.toLowerCase()), "missing audit requirement: " + item);
});

test("V104.08 does not claim legacy PII consumers have already been removed", () => {
  assert.match(doc, /no dashboard\/search runtime behavior changed/);
  assert.match(doc, /still contains multiple independent consumers/);
  assert.match(doc, /only after all consumers are migrated/);
});
