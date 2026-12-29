import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const start = html.indexOf("V.dashboard=function(){");
const end = html.indexOf("/* ===== V74 Multi-Fund: Executive Command Center", start);
assert.ok(start >= 0 && end > start, "Dashboard view boundaries exist");
const dashboard = html.slice(start, end);
const loaderStart = html.indexOf("let dashboardAggregateLoadPromise=null;");
const loaderEnd = html.indexOf("function post()", loaderStart);
assert.ok(loaderStart >= 0 && loaderEnd > loaderStart, "Dashboard aggregate loader boundaries exist");
const loader = html.slice(loaderStart, loaderEnd);

test("Dashboard no longer reads applicant-level application state", () => {
  for (const forbidden of ["S.apps", "applicant_data", "who(a)", "CH[", "appView"]) {
    assert.ok(!dashboard.includes(forbidden), "legacy Dashboard application consumer removed: " + forbidden);
  }
  assert.ok(dashboard.includes("dashboardApplicationKpi"));
  assert.ok(dashboard.includes("dashboardApplicationByTambon"));
  assert.ok(dashboard.includes("เปิดระบบใบสมัคร"));
});

test("Dashboard loads only through the V104.14 audited aggregate integration", () => {
  assert.ok(loader.includes("/supabase/functions/_shared/dashboard-aggregate-integration-v10414.mjs"));
  assert.ok(loader.includes("createSupabaseDashboardAggregateIntegration"));
  assert.ok(loader.includes("getAccessToken:async()=>{await sbAuth();return SB.cfg.sess.at;}"));
  assert.ok(loader.includes("integration.read({month,timezone:'Asia/Bangkok'})"));
  assert.ok(loader.includes("ไม่มีการใช้ข้อมูลในเครื่องแทน"));
  assert.ok(!loader.includes("S.apps"));
  assert.ok(!loader.includes("localStorage"));
  assert.ok(!loader.includes(".rpc("));
  assert.ok(html.slice(loaderEnd, loaderEnd + 350).includes("ui.page==='dashboard')mountDashboardAggregate()"));
});

test("Dashboard aggregate UI does not fabricate zero values while loading or denied", () => {
  assert.ok(dashboard.includes("<div class=\"vl\">—</div>"));
  assert.ok(loader.includes("ACCESS_DENIED"));
  assert.ok(loader.includes("ไม่สามารถโหลดข้อมูลสรุปจากฐานข้อมูลได้"));
  assert.ok(loader.includes("result.monthlyCount"));
  assert.ok(loader.includes("result.byTambon"));
});

test("modified inline scripts remain syntactically valid", () => {
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
    .map(match => match[1])
    .filter(source => source.trim() && !source.trim().startsWith("{"));
  assert.ok(scripts.length > 0, "inline script blocks found");
  for (const source of scripts) assert.doesNotThrow(() => new Function(source));
});
