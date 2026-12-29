import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../index.html", import.meta.url), "utf8");
function block(startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert.ok(start >= 0 && end > start, "source block exists: " + startMarker);
  return source.slice(start, end);
}

test("public tracking no longer matches local application number and ID suffix", () => {
  assert.ok(!source.includes("F.trackApp="));
  assert.ok(!source.includes("a.data.idc.slice(-4)"));
  assert.ok(!source.includes("x.data.idc.slice(-4)"));
  assert.ok(!source.includes("audit('app.track'"));
});

test("legacy fill-track action fails closed without reading form fields", () => {
  const actions = block("A.fillMember=()=>{};", "\nA.logout=");
  assert.match(actions, /A\.fillTrack=\(\)=>toast\('ระบบติดตามใบสมัครแบบเดิมถูกปิดไว้จนกว่าจะเชื่อมต่อ Audited Tracking API','warn'\)/);
  assert.ok(!actions.includes("trackForm"));
});

test("login statistics do not reveal an application ID suffix or auto-fill tracking", () => {
  const stats = block("function loginStats(){", "\n/* ===== actions ===== */");
  assert.ok(stats.includes("S.members.length"));
  assert.ok(!stats.includes("S.apps"));
  assert.ok(!stats.includes(".idc"));
  assert.ok(!stats.includes("a.data.idc") && !stats.includes("slice(-4)"));
  assert.ok(stats.includes("ระบบติดตามใบสมัครกำลังปรับปรุง"));
});

test("public login lock removes the legacy tracking form", () => {
  const lock = block("function v63LockPublicLogin(){", "\nv63LockPublicLogin();");
  assert.match(lock, /const track=\$\('#trackForm'\);if\(track\)track\.remove\(\)/);
});

test("V104.24 audited inbox search and V104.25 archive retirement remain present", () => {
  assert.ok(source.includes("mountAuditedApplicationsPage(root,{integration,searchIntegration,initialApplicationId})"));
  assert.ok(source.includes("A.appsExport=()=>{toast('การส่งออกใบสมัครแบบเดิมถูกปิดไว้"));
  assert.ok(source.includes("A.appPrint=d=>{toast('การพิมพ์ใบสมัครเดิมถูกปิดไว้"));
});

test("inline scripts remain syntactically valid", () => {
  const scripts = [...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
    .map(match => match[1]).filter(text => text.trim() && !text.trim().startsWith("{"));
  assert.ok(scripts.length > 0);
  for (const script of scripts) assert.doesNotThrow(() => new Function(script));
});
