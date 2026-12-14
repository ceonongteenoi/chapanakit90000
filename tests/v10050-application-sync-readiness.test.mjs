import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");

function sourceBlock(start, end) {
  const from = html.indexOf(start);
  assert.notEqual(from, -1, "missing source marker: " + start);
  const to = html.indexOf(end, from + start.length);
  assert.notEqual(to, -1, "missing end marker: " + end);
  return html.slice(from, to);
}

test("application submit still uses local save path and does not claim remote sync", () => {
  const saveApp = sourceBlock("function saveApp(status)", "A.wizDraft=");
  assert.match(saveApp, /S\.apps\.push\(a\)/);
  assert.match(saveApp, /save\(\);beep\('ok'\);return a/);
  assert.doesNotMatch(saveApp, /fetch\s*\(|v70-sync|supabase\.functions/);

  const submit = sourceBlock("A.wizSubmit=", "A.wizNext=");
  assert.match(submit, /saveApp\('pending'\)/);
  assert.doesNotMatch(submit, /fetch\s*\(|v70-sync|supabase\.functions/);
});

test("local save path is explicitly device storage, not cross-device synchronization", () => {
  const save = sourceBlock("function save()", "function group(");
  assert.match(save, /localStorage\.setItem\(KEY,JSON\.stringify\(S\)\)/);
  assert.doesNotMatch(save, /fetch\s*\(|supabase\.functions/);
});

test("Preview guard continues to block sync and direct database writes", () => {
  assert.match(html, /writes\s*=\s*\['POST','PUT','PATCH','DELETE'\]/);
  assert.match(html, /functions\\\/v1\\\/(v70-sync\|v67-user-admin)/);
  assert.match(html, /ปิด Edge Function สำหรับซิงก์ธุรกรรมและจัดการบัญชี/);
  assert.match(html, /ปิด PostgREST INSERT \/ UPDATE \/ DELETE ในรุ่นทดสอบ/);
});

test("the application form carries requested fund IDs in its data model", () => {
  assert.match(html, /funds:\['F1'\]/);
  assert.match(html, /d\.funds\.filter\(fid=>prior\.includes\(fid\)\)/);
  assert.match(html, /funds:.*slice\(\)/);
});

console.log("V100.50 application sync readiness gate: PASS (remote writes intentionally disabled)");
