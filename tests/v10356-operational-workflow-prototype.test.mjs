import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const html = await readFile(new URL("../rebuild/ui-workflows-v10355.html", import.meta.url), "utf8");

test("member search, fund and status filters are applied together", () => {
  const start = html.indexOf("function applyMemberFilters()");
  const end = html.indexOf("\ndocument.getElementById(\"screen\").addEventListener(\"click\"", start);
  assert.notEqual(start, -1, "combined filter function must exist");
  assert.notEqual(end, -1, "filter function and listeners must be bounded");
  const block = html.slice(start, end);
  assert.match(block, /getElementById\("q"\)/);
  assert.match(block, /getElementById\("fundFilter"\)/);
  assert.match(block, /getElementById\("stateFilter"\)/);
  assert.match(block, /matchesQuery&&matchesFund&&matchesState/);
  assert.match(block, /addEventListener\("input".*applyMemberFilters\(\)/);
  assert.match(block, /addEventListener\("change".*applyMemberFilters\(\)/);
});

test("prototype clearly identifies synthetic data and blocks write-like actions", () => {
  assert.match(html, /ข้อมูลสังเคราะห์เท่านั้น/);
  assert.match(html, /ไม่มีการอ่านหรือเขียนข้อมูลสมาชิกจริง/);
  assert.match(html, /ยังปิดอยู่ใน UI Preview และไม่มีการบันทึกข้อมูล/);
});

test("welfare fund is presented as collection-only, not an application target", () => {
  const appStart = html.indexOf('applications:{');
  const appEnd = html.indexOf('\nfunds:{', appStart);
  assert.notEqual(appStart, -1);
  const applicationScreen = html.slice(appStart, appEnd);
  assert.match(applicationScreen, /สวัสดิการลาดบัวขาว/);
  assert.match(applicationScreen, /ไม่เปิดรับสมัคร/);
  assert.match(applicationScreen, /ไม่เปิด workflow สมัครสมาชิกฌาปนกิจ/);
});
