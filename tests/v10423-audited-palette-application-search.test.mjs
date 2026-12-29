import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const start = html.indexOf("async function palResults(q){");
const end = html.indexOf("A.palRun=", start);
assert.ok(start >= 0 && end > start, "async palette search function exists");
const palette = html.slice(start, end);
const input = html.slice(html.indexOf("IN.claimCalc=()=>claimCalc()"), html.indexOf("IN.idLive=el=>"));

test("command palette uses only the audited application-number search adapter", () => {
  assert.ok(palette.includes("/supabase/functions/_shared/application-number-search-integration-v10422.mjs"));
  assert.ok(palette.includes("createSupabaseApplicationNumberSearchIntegration"));
  assert.ok(palette.includes("integration.search({query:q,limit:5})"));
  assert.ok(palette.includes("getAccessToken:async()=>{await sbAuth();return SB.cfg.sess.at;}"));
  for (const forbidden of ["S.apps", "applicant_data", "a.data.idc", "who(a)", "appDrawer"]) {
    assert.ok(!palette.includes(forbidden), "local applicant search forbidden: " + forbidden);
  }
});

test("palette result fields contain application number and canonical status only", () => {
  assert.ok(palette.includes("t:item.applicationNo"));
  assert.ok(palette.includes("labels[item.status]"));
  assert.ok(palette.includes("window.__auditedApplicationOpenId=String(item.id)"));
  assert.ok(palette.includes("A.nav({page:'applications'})"));
  assert.ok(!palette.includes("item.applicantName"));
  assert.ok(!palette.includes("item.idc"));
  assert.ok(!palette.includes("item.phone"));
});

test("palette bounds query, debounces input and ignores stale responses", () => {
  assert.ok(palette.includes("q.length>=3&&q.length<=40"));
  assert.ok(palette.includes("!/[%_\\\\\\s]/.test(q)"));
  assert.ok(palette.includes("sequence!==palSearchSequence"));
  assert.ok(palette.includes("window.__pal=[]"));
  assert.ok(input.includes("window.__pal=[]"));
  assert.ok(input.includes("palSearchTimer=setTimeout(()=>palResults(value),220)"));
  assert.ok(input.includes("palSearchSequence++"));
});

test("API errors do not restore local search and route remains available", () => {
  assert.ok(palette.includes("ค้นหาเลขที่ใบสมัครไม่ได้"));
  assert.ok(palette.includes("ระบบค้นหาแบบตรวจสอบสิทธิ์ไม่พร้อมใช้งาน"));
  assert.ok(palette.includes("run:()=>A.nav({page:'applications'})"));
  assert.ok(palette.includes("if(error&&error.code!=='INVALID_REQUEST')"));
});

test("inline scripts remain syntactically valid", () => {
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
    .map(match => match[1])
    .filter(source => source.trim() && !source.trim().startsWith("{"));
  assert.ok(scripts.length > 0);
  for (const source of scripts) assert.doesNotThrow(() => new Function(source));
});
