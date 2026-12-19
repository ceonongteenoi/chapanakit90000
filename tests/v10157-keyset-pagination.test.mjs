import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../index.html", import.meta.url), "utf8");
const adapter = source.match(/async function all\(table, select='\*'\) \{[\s\S]*?\n  \}/)?.[0];

test("V101.57 uses a unique stable key for every normalized table family", () => {
  assert.ok(adapter, "V67Adapter all() loader must exist");
  assert.match(adapter, /v67_profiles:'user_id'/);
  assert.match(adapter, /v67_app_settings:'setting_key'/);
  assert.match(adapter, /const orderKey=orderKeyByTable\[table\]\|\|'id'/);
  assert.match(adapter, /&order=\$\{orderKey\}\.asc/);
});

test("V101.57 advances by the last key instead of increasing an offset", () => {
  assert.ok(adapter, "V67Adapter all() loader must exist");
  assert.match(adapter, /const cursorFilter=cursor===null\?'':\x60&\$\{orderKey\}=gt\.\$\{encodeURIComponent\(cursor\)\}\x60/);
  assert.match(adapter, /Range:\x600-\$\{page-1\}\x60/);
  assert.doesNotMatch(adapter, /start\s*\+=\s*page|Range:\x60\$\{start\}/);
});

test("V101.57 fails closed on invalid cursor keys and keeps the row cap", () => {
  assert.ok(adapter, "V67Adapter all() loader must exist");
  assert.match(adapter, /value===null\|\|value===undefined/);
  assert.match(adapter, /numericOrderKeyTables=new Set\\(\\['v67_audit_events'\\]\\)/);
  assert.match(adapter, /BigInt\\(a\\)>BigInt\\(b\\)/);
  assert.match(adapter, /numericOrderKeyTables\\.has\\(table\\).*\\^\\\\d\\+\\$/);
  assert.match(adapter, /!compareKeys\\(normalized,String\\(pageCursor\\)\\)/);
  assert.match(adapter, /pageCursor=normalized/);
  assert.match(adapter, /out\.length>20000/);
  assert.match(adapter, /not a transaction snapshot|This is not a transaction snapshot/);
});

test("V101.61 validates every row key and strict cursor progression", () => {
  assert.ok(adapter, "V67Adapter all() loader must exist");
  assert.match(adapter, /for\(const row of batch\)/);
  assert.match(adapter, /row\?\.\[orderKey\]/);
  assert.match(adapter, /value===null\|\|value===undefined/);
  assert.match(adapter, /numericOrderKeyTables=new Set\\(\\['v67_audit_events'\\]\\)/);
  assert.match(adapter, /BigInt\\(a\\)>BigInt\\(b\\)/);
  assert.match(adapter, /numericOrderKeyTables\\.has\\(table\\).*\\^\\\\d\\+\\$/);
  assert.match(adapter, /!compareKeys\\(normalized,String\\(pageCursor\\)\\)/);
  assert.match(adapter, /pageCursor=normalized/);
});
