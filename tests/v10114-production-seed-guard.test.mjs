import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../index.html", import.meta.url), "utf8");

test("production host allowlist remains explicit", () => {
  assert.match(source, /APP_PRODUCTION_HOSTS=new Set\(\[/);
  assert.match(source, /chapanakit90000\.vercel\.app/);
  assert.match(source, /APP_IS_PRODUCTION=APP_PRODUCTION_HOSTS\.has\(location\.hostname\.toLowerCase\(\)\)/);
});

test("production boots an empty authenticated shell without reading local snapshots", () => {
  const load = source.slice(source.indexOf("function load(){"), source.indexOf("function save(){"));
  assert.match(load, /if\(APP_IS_PRODUCTION\)return\{S:emptyProductionState\(\),migrated:false,productionBlocked:false,reason:'awaiting-authenticated-cloud-load'\}/);
  assert.ok(load.indexOf("if(APP_IS_PRODUCTION)return") < load.indexOf("localStorage.getItem"));
  assert.match(load, /return\{S:seed\(\),migrated:false\}/);
});

test("production login requires an active Admin profile and loads normalized cloud data", () => {
  assert.match(source, /if\(p\.role!=='admin'\)throw new Error\('ขณะนี้กำลังกู้คืนการอ่านข้อมูล Production/);
  assert.match(source, /const productionCloudState=APP_IS_PRODUCTION\?await loadProductionReadState\(p\):null/);
  assert.match(source, /if\(productionCloudState\)\{S=productionCloudState;reindex\(\);\}/);
  assert.match(source, /if\(!APP_IS_PRODUCTION\)SB\.save0\(\)/, "Production must not persist the cloud snapshot into browser-local storage");
});

test("production recovery keeps Supabase business writes disabled", () => {
  assert.match(source, /v70-sync client transport\. Prepared but deliberately not wired to business forms yet/);
  assert.match(source, /V67Adapter = \(\(\) => \{/);
  assert.match(source, /read-only first pass\. No writes until CRUD tests pass/);
});

test("production recovery never deletes browser-local records", () => {
  const load = source.slice(source.indexOf("function load(){"), source.indexOf("function save(){"));
  assert.doesNotMatch(load, /localStorage\.removeItem\(/);
  assert.doesNotMatch(load, /localStorage\.clear\(/);
});

test("Production recovery exposes read-only notice and blocks permission-gated mutations", () => {
  assert.match(source, /Production Recovery — โหมดอ่านอย่างเดียว/);
  assert.match(source, /if\(APP_IS_PRODUCTION\)\{toast\('Production อยู่ในโหมดกู้คืนแบบอ่านอย่างเดียว/);
  assert.match(source, /if\(APP_IS_PRODUCTION&&!\/\\\.\(view\|read\)\$\//);
});

test("Production save function cannot persist business state to localStorage", () => {
  assert.match(source, /function save\(\)\{if\(APP_IS_PRODUCTION\)return false;clearTimeout\(saveT\)/);
});

test("restored Production sessions are revalidated and reload cloud state", () => {
  const start = source.indexOf("async function v67RevalidateSession()");
  const end = source.indexOf("async function sbStaffLogin", start);
  const fn = source.slice(start, end);
  assert.match(fn, /if\(APP_IS_PRODUCTION&&p\.role!=='admin'\)throw new Error/);
  assert.match(fn, /const productionCloudState=APP_IS_PRODUCTION\?await loadProductionReadState\(p\):null/);
  assert.match(fn, /if\(productionCloudState\)\{S=productionCloudState;reindex\(\)\}render\(\)/);
});
