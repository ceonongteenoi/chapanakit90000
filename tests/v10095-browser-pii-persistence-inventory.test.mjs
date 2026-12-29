import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../index.html", import.meta.url), "utf8");

test("V100.95 inventory: whole application state is persisted locally", () => {
  assert.match(source, /localStorage\.setItem\(KEY,JSON\.stringify\(S\)\)/);
  assert.match(source, /function saveApp\(status\)/);
  assert.match(source, /const d=collect\(\)/);
  assert.match(source, /S\.apps\.push\(a\)/);
});

test("V100.95 inventory: historical broad applicant_data access is tracked as remediated in V104.31", () => {
  assert.doesNotMatch(source, /v67_applications:'[^']*applicant_data/);
  assert.doesNotMatch(source, /data:a\.applicant_data\|\|\{\}/);
});

test("V100.95 inventory: legacy KV sync traverses all state categories", () => {
  assert.match(source, /for\(const k of Object\.keys\(S\)\)/);
  assert.match(source, /sbPush\(k,rev,exists,body,mh\)/);
  assert.match(source, /legacyKvDisabled:true/);
});

test("V104.38: local JSON backup excludes applicant records from its snapshot", () => {
  assert.match(source, /function safeLocalBackupSnapshot\(\)/);
  assert.match(source, /data\.apps=\[\]/);
  assert.match(source, /data:safeLocalBackupSnapshot\(\)/);
  assert.doesNotMatch(source, /data:S\}/);
});

test("V104.38: browser backup exports serialize only the sanitized snapshot", () => {
  assert.match(source, /JSON\.stringify\(payload,null,2\)/);
  assert.match(source, /JSON\.stringify\(snapshot,null,1\)/);
  assert.match(source, /safeLocalBackupSnapshot\(\)/);
  assert.doesNotMatch(source, /JSON\.stringify\(S,null,1\)/);
});

test("V100.95 inventory: intake and payment evidence can contain data URLs", () => {
  assert.match(source, /dataUrl:W\.card\.keep\?W\.card\.dataUrl:null/);
  assert.match(source, /dataUrl:card\.dataUrl/);
  assert.match(source, /async function proofRead\(f\)/);
});

test("V100.95 inventory: persistent remember-login and session storage paths are explicit", () => {
  assert.match(source, /localStorage\.setItem\('ck57rm',JSON\.stringify/);
  assert.match(source, /sessionStorage\.setItem\('ck57sbauth',JSON\.stringify/);
});

test("V100.95 is an inventory, not a security pass or release approval", async () => {
  const doc = await readFile(
    new URL("../docs/V100.95-BROWSER-PII-PERSISTENCE-INVENTORY.md", import.meta.url),
    "utf8",
  );
  assert.match(doc, /release gate ยังคง BLOCKED/i);
  assert.match(doc, /ไม่ใช่การยืนยันว่าระบบปลอดภัย/);
  assert.match(doc, /ไม่มีการเปลี่ยน frontend runtime/);
});
