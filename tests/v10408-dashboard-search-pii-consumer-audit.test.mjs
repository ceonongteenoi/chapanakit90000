import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../index.html", import.meta.url), "utf8");
const doc = await readFile(new URL("../docs/V10408-dashboard-search-pii-consumer-audit.md", import.meta.url), "utf8");
const dashboardStart = source.indexOf("V.dashboard=function(){");
const dashboardEnd = source.indexOf("/* ===== V74 Multi-Fund", dashboardStart);
const executiveStart = source.indexOf("V.executive=function(){");
const executiveEnd = source.indexOf("/* members */", executiveStart);
const paletteStart = source.indexOf("async function palResults(q){");
const paletteEnd = source.indexOf("A.palRun=", paletteStart);
assert.ok(dashboardStart >= 0 && dashboardEnd > dashboardStart);
assert.ok(executiveStart >= 0 && executiveEnd > executiveStart);
assert.ok(paletteStart >= 0 && paletteEnd > paletteStart);
const dashboard = source.slice(dashboardStart, dashboardEnd);
const executive = source.slice(executiveStart, executiveEnd);
const palette = source.slice(paletteStart, paletteEnd);

test("V104.15 and V104.16 migrate Dashboard and Executive application metrics off S.apps", () => {
  for (const [name, block] of [["Dashboard", dashboard], ["Executive Center", executive]]) {
    for (const forbidden of ["S.apps", "applicant_data", "a.data.tambon", "who(a)"]) {
      assert.ok(!block.includes(forbidden), name + " must not use " + forbidden);
    }
  }
  assert.ok(dashboard.includes("dashboardApplicationKpi"));
  assert.ok(dashboard.includes("dashboardApplicationByTambon"));
  assert.ok(executive.includes("executiveApplicationKpi"));
  assert.ok(executive.includes("executiveApplicationByTambon"));
});

test("V104.17 navigation badge and V104.23 palette use audited aggregate/search APIs", () => {
  const navStart = source.indexOf("const NAV=[");
  const navEnd = source.indexOf("function renderNav()", navStart);
  const nav = source.slice(navStart, navEnd);
  assert.ok(!nav.includes("S.apps"));
  assert.ok(source.includes("mountApplicationNavAggregateBadge"));
  assert.ok(palette.includes("application-number-search-integration-v10422.mjs"));
  assert.ok(palette.includes("t:item.applicationNo"));
  assert.ok(palette.includes("window.__auditedApplicationOpenId=String(item.id)"));
  for (const forbidden of ["S.apps", "applicant_data", "a.data.idc", "who(a)", "appDrawer"]) {
    assert.ok(!palette.includes(forbidden), "palette must not use " + forbidden);
  }
});

test("legacy application filter and other readers remain explicitly tracked blockers", () => {
  const legacyFilter = source.slice(source.indexOf("function aFilter(){"), source.indexOf("\\nV.v85center=function(){", source.indexOf("function aFilter(){")));
  assert.match(legacyFilter, /function aFilter\(\)\\s*\\{\\s*return \\[\\];\\s*\\}/);
  assert.ok(!legacyFilter.includes("S.apps") && !legacyFilter.includes(".idc") && !legacyFilter.includes(".phone"));
  assert.match(source, /A\.appsExport=\(\)=>\{toast\('การส่งออกใบสมัครแบบเดิมถูกปิดไว้/);
  const normalizedDoc = doc.toLowerCase();
  for (const item of [
    "Dashboard KPI", "Dashboard latest applications", "Executive center",
    "Application filter/search", "Global command palette",
    "audited aggregate DTO", "bounded audited application-search endpoint",
    "do not silently fall back to", "canonical application tambon_id",
    "V104.15", "V104.16", "V104.17", "V104.18", "V104.23",
    "V104.25", "legacy local queue/archive/table/statistics renderers are disabled", "legacy bulk and full application exports fail closed",
    "not been merged into",
  ]) assert.ok(normalizedDoc.includes(item.toLowerCase()), "missing audit requirement/status: " + item);
});

test("V104.08 remains a historical source audit, not a claim of full PII migration", () => {
  assert.match(doc, /V104\.08 itself did not change runtime behavior/);
  assert.match(doc, /still contains multiple independent consumers/);
  assert.match(doc, /only after all consumers are migrated/);
});
