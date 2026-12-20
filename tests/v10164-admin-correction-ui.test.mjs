import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import test from "node:test";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
  .map((match) => match[1])
  .filter((source) => source.trim().length > 0);

test("all inline application scripts parse", () => {
  assert.ok(scripts.length > 0, "expected at least one inline application script");
  for (const source of scripts) new vm.Script(source);
});

const source = scripts.join("\n");

test("Admin correction navigation and route are Admin-only", () => {
  assert.match(source, /p:'adminCorrection'.*perm:'admin\.correction\.view'/);
  assert.match(source, /V\.adminCorrection=function\(\)/);
  assert.match(source, /sess\.role!=='admin'/);
});

test("V101.64 remains release-gated by default", () => {
  assert.match(source, /const V10164_ADMIN_CORRECTION_ENABLED=false;/);
  assert.match(source, /if\(!V10164_ADMIN_CORRECTION_ENABLED\)/);
});

test("Admin correction reads only minimum member, fund and relationship fields", () => {
  assert.match(source, /adminCorrectionReadAll\('v67_member_funds','id,member_id,fund_id,status,joined_at'\)/);
  assert.match(source, /adminCorrectionReadAll\('v67_members','id,member_code,full_name,first_name,last_name,member_status,tambon_id'\)/);
  assert.match(source, /adminCorrectionReadAll\('v67_funds','id,fund_code,name,is_active,tambon_id'\)/);
  assert.doesNotMatch(source, /adminCorrectionReadAll\('v67_members',[^)]*(?:id_card|phone|address)/);
});

test("V101.64 calls only the idempotent V2 RPC with expected identity and operation key", () => {
  assert.match(source, /rpc\/v67_admin_correct_member_fund_relationship_v2/);
  for (const key of [
    "p_relationship_id", "p_expected_member_id", "p_expected_fund_id",
    "p_new_member_id", "p_new_fund_id", "p_reason", "p_operation_key"
  ]) assert.ok(source.includes(key), `missing RPC argument ${key}`);
  assert.match(source, /ADMIN_CORRECTION\.operationKey/);
  assert.match(source, /Keep the same operation key and payload on retry/);
});

test("UI requires a review step, a reason, and a confirmed result", () => {
  assert.match(source, /reason\.length<8/);
  assert.match(source, /adminCorrectionPreview/);
  assert.match(source, /adminCorrectionSubmit/);
  assert.match(source, /result\.status!=='completed'/);
});

test("ambiguous submission retries preserve the original key and block cancel-and-regenerate", () => {
  assert.match(source, /ADMIN_CORRECTION\.attempted=true/);
  assert.match(source, /if\(ADMIN_CORRECTION\.attempted\)return toast/);
  assert.match(source, /Keep the same operation key and payload on retry/);
});

test("Admin correction in-memory records and operation key are cleared on logout", () => {
  assert.match(source, /function adminCorrectionReset\\(\\)/);
  assert.match(source, /if\\(typeof adminCorrectionReset==='function'\\)adminCorrectionReset\\(\\)/);
  assert.match(source, /operationKey:'',result:null/);
});
