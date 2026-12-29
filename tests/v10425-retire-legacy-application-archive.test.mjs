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

test("legacy local application filter no longer reads local applicant data", () => {
  const filter = block("function aFilter(){", "\nV.v85center=function(){");
  assert.match(filter, /function aFilter\(\)\s*\{\s*return \[\];\s*\}/);
  for (const forbidden of ["S.apps", "who(", "applicant_data", ".idc", ".phone", ".tambon"]) {
    assert.ok(!filter.includes(forbidden), "legacy filter must not access " + forbidden);
  }
});

test("legacy queue, archive, table and statistics views are disabled", () => {
  const queue = block("function queueView(){", "\nfunction archiveView(){");
  const archive = block("function archiveView(){", "\nfunction archiveTable(){");
  const table = block("function archiveTable(){", "\nfunction apBulk(){");
  const stats = block("function statsView(){", "\nfunction v100BeneficiaryDisplayName(b){");
  for (const [name, code] of [["queue", queue], ["archive", archive], ["table", table], ["stats", stats]]) {
    assert.match(code, /return '<div class="bn warn">/);
    for (const forbidden of ["S.apps", "applicant_data", "who(", "cardSrc(", "screen("]) {
      assert.ok(!code.includes(forbidden), name + " legacy view must not access " + forbidden);
    }
  }
});

test("legacy application exports fail closed without invoking local export", () => {
  const bulk = block("A.apBulkExport=", "\nA.appsExport=");
  const all = block("A.appsExport=", "\nfunction exportApps(");
  assert.ok(bulk.includes("return false"));
  assert.ok(all.includes("return false"));
  assert.ok(!bulk.includes("S.apps") && !bulk.includes("exportApps("));
  assert.ok(!all.includes("aFilter") && !all.includes("exportApps("));
});

test("current Applications route remains the audited read-only inbox", () => {
  const route = block("V.applications=function(){", "\nconst apBody=");
  assert.ok(route.includes("auditedApplicationsRoot"));
  assert.ok(route.includes("อ่านผ่าน API ที่ตรวจสอบสิทธิ์และบันทึก Audit"));
  assert.ok(source.includes("mountAuditedApplicationsPage(root,{integration,searchIntegration,initialApplicationId})"));
  assert.ok(source.includes("A.appPrint=d=>{toast('การพิมพ์ใบสมัครเดิมถูกปิดไว้"));
});

test("inline scripts remain syntactically valid", () => {
  const scripts = [...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
    .map(match => match[1]).filter(text => text.trim() && !text.trim().startsWith("{"));
  assert.ok(scripts.length > 0);
  for (const script of scripts) assert.doesNotThrow(() => new Function(script));
});
