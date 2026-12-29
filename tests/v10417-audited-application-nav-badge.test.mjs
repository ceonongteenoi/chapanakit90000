import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const navStart = html.indexOf("const NAV=[");
const navEnd = html.indexOf("function renderNav()", navStart);
assert.ok(navStart >= 0 && navEnd > navStart);
const nav = html.slice(navStart, navEnd);
const loaderStart = html.indexOf("let applicationNavAggregatePromise=null;");
const loaderEnd = html.indexOf("function post()", loaderStart);
assert.ok(loaderStart >= 0 && loaderEnd > loaderStart);
const loader = html.slice(loaderStart, loaderEnd);

test("application navigation badge no longer counts local S.apps", () => {
  const item = nav.match(/\{p:'applications',[^\n]+/);
  assert.ok(item);
  assert.ok(item[0].includes("perm:'app.view'"));
  assert.ok(!item[0].includes("badge:"));
  assert.ok(!nav.includes("S.apps"));
});

test("badge is populated only from the audited aggregate adapter", () => {
  assert.ok(loader.includes("/supabase/functions/_shared/dashboard-aggregate-integration-v10414.mjs"));
  assert.ok(loader.includes("createSupabaseDashboardAggregateIntegration"));
  assert.ok(loader.includes("integration.read({month,timezone:'Asia/Bangkok'})"));
  assert.ok(loader.includes("result.submittedCount+result.underReviewCount"));
  assert.ok(loader.includes("aria-label"));
  assert.ok(!loader.includes("S.apps"));
  assert.ok(!loader.includes("applicant_data"));
  assert.ok(!loader.includes("localStorage"));
  assert.ok(!loader.includes(".rpc("));
});

test("missing session or denied API does not fall back to local application counts", () => {
  assert.ok(loader.includes("if(!SB.cfg.sess||!SB.cfg.url||!SB.cfg.key)return"));
  assert.ok(loader.includes("Fail closed"));
  assert.ok(loader.includes("if(badge)badge.remove()"));
  assert.ok(html.slice(loaderEnd, loaderEnd + 500).includes("mountApplicationNavAggregateBadge()"));
});

test("inline scripts remain syntactically valid", () => {
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
    .map(match => match[1])
    .filter(source => source.trim() && !source.trim().startsWith("{"));
  assert.ok(scripts.length > 0);
  for (const source of scripts) assert.doesNotThrow(() => new Function(source));
});
