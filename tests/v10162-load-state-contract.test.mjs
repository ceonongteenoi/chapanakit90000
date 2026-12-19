import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../index.html", import.meta.url), "utf8");
const adapter = source.match(/const V67Adapter\s*=\s*\(\(\)\s*=>\s*\{[\s\S]*?\n\}\)\(\);/)?.[0];
const stateCommit = source.match(/async function v67LoadIntoState\(\)\{[^}]+\}/)?.[0];

test("V101.62 exposes explicit per-table load states without empty fallbacks", () => {
  assert.ok(adapter, "V67Adapter must exist");
  assert.ok(adapter.includes("latestLoadStatus=Object.create(null)"));
  assert.ok(adapter.includes("status:latestLoadStatus[n]?.status||'not-requested'"));
  assert.ok(adapter.includes("status:'loading'"));
  assert.ok(adapter.includes("status:'loaded',rowCount:rows.length"));
  assert.ok(adapter.includes("status:code===401||code===403?'denied':'failed'"));
  assert.ok(adapter.includes("statusText.match(/^(401|403)\\b/)"));
  assert.ok(adapter.includes("return {load,counts,getLoadStatus}"));
  assert.doesNotMatch(adapter, /catch\([^)]*\)\s*\{\s*return\s*\[\s*\]\s*;?/);
});

test("V101.62 keeps shared state replacement atomic after the full load", () => {
  assert.ok(stateCommit, "v67LoadIntoState must exist");
  assert.match(stateCommit, /await V67Adapter\.load\(\);S=next;reindex\(\)/);
});
