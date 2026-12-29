import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const start = html.indexOf("V.executive=function(){");
const end = html.indexOf("/* members */", start);
assert.ok(start >= 0 && end > start, "Executive Center boundaries exist");
const executive = html.slice(start, end);
const loaderStart = html.indexOf("let executiveAggregateLoadPromise=null;");
const loaderEnd = html.indexOf("function post()", loaderStart);
assert.ok(loaderStart >= 0 && loaderEnd > loaderStart, "Executive aggregate loader boundaries exist");
const loader = html.slice(loaderStart, loaderEnd);

test("Executive Center no longer derives application metrics from applicant JSON", () => {
  for (const forbidden of ["S.apps", "applicant_data", "a.data.tambon", "pendingApps"]) {
    assert.ok(!executive.includes(forbidden), "legacy Executive application consumer removed: " + forbidden);
  }
  assert.ok(executive.includes("executiveApplicationKpi"));
  assert.ok(executive.includes("executiveApplicationWorkload"));
  assert.ok(executive.includes("executiveApplicationByTambon"));
});

test("Executive Center uses the audited aggregate adapter and canonical tambon grouping", () => {
  assert.ok(loader.includes("/supabase/functions/_shared/dashboard-aggregate-integration-v10414.mjs"));
  assert.ok(loader.includes("createSupabaseDashboardAggregateIntegration"));
  assert.ok(loader.includes("integration.read({month,timezone:'Asia/Bangkok'})"));
  assert.ok(loader.includes("result.byTambon.map(row=>"));
  assert.ok(loader.includes("row.tambonId") === false, "rendering uses canonical grouped DTO rows; no applicant JSON lookup");
  assert.ok(loader.includes("result.submittedCount+result.underReviewCount"));
  assert.ok(loader.includes("ไม่มีการใช้ข้อมูลในเครื่องแทน"));
  assert.ok(!loader.includes("S.apps") && !loader.includes("applicant_data"));
  assert.ok(!loader.includes(".rpc(") && !loader.includes("localStorage"));
  assert.ok(html.slice(loaderEnd, loaderEnd + 420).includes("ui.page==='executive')mountExecutiveAggregate()"));
});

test("Executive aggregate failures do not fabricate zero values or use a local fallback", () => {
  assert.ok(executive.includes("<div class=\"vl\">—</div>"));
  assert.ok(loader.includes("ACCESS_DENIED"));
  assert.ok(loader.includes("ไม่สามารถโหลดข้อมูลสรุปจากฐานข้อมูลได้"));
  assert.ok(loader.includes("result.monthlyCount"));
  assert.ok(loader.includes("result.unassignedCount"));
});

test("inline scripts remain syntactically valid after Executive Center migration", () => {
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
    .map(match => match[1])
    .filter(source => source.trim() && !source.trim().startsWith("{"));
  assert.ok(scripts.length > 0);
  for (const source of scripts) assert.doesNotThrow(() => new Function(source));
});
