import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = await readFile(new URL("../index.html", import.meta.url), "utf8");
const loginStart = source.indexOf("async function sbStaffLogin(");
const loginEnd = source.indexOf("F.staffLogin=", loginStart);
assert.ok(loginStart >= 0 && loginEnd > loginStart, "staff login function must be present");
const login = source.slice(loginStart, loginEnd);

test("Production staff login keeps the explicit Admin-only gate", () => {
  assert.match(login, /if\s*\(p\.role\s*!==\s*'admin'\)/);
  assert.match(login, /APP_IS_PRODUCTION\s*\?\s*await\s+V67Adapter\.load\(\)\s*:\s*null/);
});

test("Supabase Auth success is distinguished from downstream profile and cloud failures", () => {
  assert.match(login, /let\s+authAccepted\s*=\s*false\s*,\s*loginStage\s*=\s*'supabase-auth'/);
  assert.match(login, /if\s*\(!u\.id\)[\s\S]*?authAccepted\s*=\s*true\s*;\s*loginStage\s*=\s*'profile-check'/);
  assert.match(login, /loginStage\s*=\s*'cloud-read'|APP_IS_PRODUCTION\s*\?\s*await\s+V67Adapter\.load/);
  assert.match(login, /if\s*\(!authAccepted\)\s*\{\s*SB\.cfg\.sess\s*=\s*null\s*;\s*SB\.cfg\.email\s*=\s*''\s*;\s*\}/);
  assert.match(login, /authAccepted\s*\?\s*'<br><span class="sm">ยืนยันตัวตน Supabase สำเร็จแล้ว/);
});

test("An application session is not created until profile and Production cloud checks pass", () => {
  const profileCheck = login.indexOf("const p=await v67FetchProfile(u.id)");
  const roleGate = login.indexOf("if(p.role!=='admin')");
  const cloudRead = login.indexOf("const productionCloudState=APP_IS_PRODUCTION?await V67Adapter.load():null");
  const appSession = login.indexOf("sess={mode:'staff'");
  const persistSession = login.indexOf("sessionStorage.setItem('ck52',JSON.stringify(sess))");
  assert.ok(profileCheck >= 0 && roleGate > profileCheck && cloudRead > roleGate);
  assert.ok(appSession > cloudRead && persistSession > appSession);
});

test("Login errors identify the failed stage without rendering raw server HTML", () => {
  assert.match(login, /const stageLabel=loginStage===/);
  assert.match(login, /esc\(e\.message\.slice\(0,180\)\)/);
  assert.match(login, /ยืนยันขั้นตอน '\+stageLabel/);
});

test("The Production adapter remains read-only with explicit column projections", () => {
  const adapterStart = source.indexOf("const V67Adapter = (() =>");
  const adapterEnd = source.indexOf("})();", adapterStart);
  assert.ok(adapterStart >= 0 && adapterEnd > adapterStart, "V67Adapter must be present");
  const adapter = source.slice(adapterStart, adapterEnd);
  assert.match(adapter, /async function load\(\)/);
  assert.match(adapter, /const selectByTable=\{/);
  assert.match(adapter, /return all\(n,projection\)/);
  assert.doesNotMatch(adapter, /method\s*:\s*['"](?:POST|PATCH|PUT|DELETE)['"]/i);
  assert.doesNotMatch(adapter, /select=\*|select:\s*['"]\*['"]/i);
});
