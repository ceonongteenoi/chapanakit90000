import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");

function blockBetween(start, end) {
  const from = html.indexOf(start);
  const to = html.indexOf(end, from);
  assert.ok(from >= 0 && to > from, "expected source block " + start);
  return html.slice(from, to);
}

test("V102.04 legacy KV fallback is restricted to an authenticated Admin profile", () => {
  const loader = blockBetween("async function loadLegacyKvReadOnly(profile)", "async function loadProductionReadState(profile)");
  assert.match(loader, /profile\.role!=='admin'/);
  assert.match(loader, /await sbf\('\/rest\/v1\/kv\?select=key,data&key=not\.like\.b:\*\&order=key\.asc'\)/);
  assert.match(loader, /const allowed=new Set\(\['settings','funds','members','apps','pays','exps','claims','levies','audit','notes','views','counters'\]\)/);
  assert.match(loader, /for\(const key of \['funds','members','apps'\]\)/);
  assert.doesNotMatch(loader, /sbPush\s*\(|sbSync\s*\(/);
});

test("V102.04 rejects unknown, duplicate, malformed and incomplete legacy KV data", () => {
  const loader = blockBetween("async function loadLegacyKvReadOnly(profile)", "async function loadProductionReadState(profile)");
  assert.match(loader, /!allowed\.has\(key\)\|\|seen\.has\(key\)/);
  assert.match(loader, /arrayKeys\.has\(key\)&&!Array\.isArray\(value\)/);
  assert.match(loader, /คลังข้อมูลเดิมขาดหมวด/);
  assert.match(loader, /next\._legacyKvReadOnly=true/);
});

test("V102.04 prefers normalized business data and uses legacy KV only when normalized members and applications are empty", () => {
  const loader = blockBetween("async function loadProductionReadState(profile)", "async function blobIn(d)");
  assert.match(loader, /Number\(counts\.v67_members\)>0\|\|Number\(counts\.v67_applications\)>0/);
  assert.match(loader, /if\(!profile\|\|profile\.role!=='admin'\)return normalized/);
  assert.match(loader, /return await loadLegacyKvReadOnly\(profile\)/);
});

test("V102.04 both login and session revalidation use the guarded production loader", () => {
  const occurrences = html.split("await loadProductionReadState(p)").length - 1;
  assert.equal(occurrences, 2);
  assert.doesNotMatch(html, /APP_IS_PRODUCTION\?await V67Adapter\.load\(\):null/);
});

test("V102.04 Production UI clearly states that recovered legacy data is read-only", () => {
  assert.match(html, /กำลังแสดงข้อมูลเดิมจากคลัง KV โดยให้สิทธิ์เฉพาะ Admin และอ่านอย่างเดียว/);
  assert.match(html, /การเพิ่ม แก้ไข ลบ อนุมัติ และบันทึกธุรกรรมยังถูกปิดไว้/);
});

test("V102.05 accepts the two known legacy auxiliary collections as arrays", () => {
  const loader = blockBetween("async function loadLegacyKvReadOnly(profile)", "async function loadProductionReadState(profile)");
  assert.match(loader, /'duplicateReviews','memberLinks'\]\)/);
  assert.match(loader, /'duplicateReviews','memberLinks'\]\);/);
});
