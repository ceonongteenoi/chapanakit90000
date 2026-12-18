import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../index.html", import.meta.url), "utf8");

test("production host allowlist is explicit and isolated from development", () => {
  assert.match(source, /APP_PRODUCTION_HOSTS=new Set\(\[/);
  assert.match(source, /chapanakit90000\.vercel\.app/);
  assert.match(source, /chapanakit90000-git-main-chapanakij90000\.vercel\.app/);
  assert.match(source, /APP_IS_PRODUCTION=APP_PRODUCTION_HOSTS\.has\(location\.hostname\.toLowerCase\(\)\)/);
});

test("production refuses known synthetic seed data", () => {
  assert.match(source, /const knownDemo=Array\.isArray\(s\.audit\)&&s\.audit\.some\(e=>e&&\(e\.action==='system\.seed'/);
  assert.match(source, /reason:knownDemo\?'demo-seed':'unverified-browser-state'/);
});

test("production refuses all browser-local snapshots, including unmarked snapshots", () => {
  assert.match(source, /if\(APP_IS_PRODUCTION\)\{\s*const knownDemo=Array\.isArray\(s\.audit\)/);
  assert.match(source, /reason:knownDemo\?'demo-seed':'unverified-browser-state'/);
});

test("production refuses automatic seed fallback when no approved local state exists", () => {
  assert.match(source, /if\(APP_IS_PRODUCTION\)return\{S:emptyProductionState\(\),migrated:false,productionBlocked:true,reason:'no-approved-production-state'\}/);
  assert.match(source, /return\{S:seed\(\),migrated:false\}/);
});

test("production defaults do not insert the synthetic F5 fund", () => {
  assert.match(source, /if\(!s\.funds\.some\(f=>f\.id==='F5'\)\)\{if\(!APP_IS_PRODUCTION\)s\.funds\.push/);
});

test("blocked production boot displays a maintenance notice before rendering the app", () => {
  assert.match(source, /if\(r\.productionBlocked\)\{document\.documentElement\.dataset\.theme='paper'/);
  assert.match(source, /ระบบ Production ปิดการสร้างและแสดงข้อมูลตัวอย่างอัตโนมัติ/);
  assert.match(source, /ข้อมูลเดิมในเบราว์เซอร์ไม่ได้ถูกลบ/);
});

test("production containment does not delete existing browser records", () => {
  const guard = source.slice(source.indexOf("const KEY='chapanikit4t_v52'"), source.indexOf("function save(){"));
  assert.doesNotMatch(guard, /localStorage\.removeItem\(KEY\)/);
  assert.doesNotMatch(guard, /localStorage\.clear\(/);
});
