import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");

function between(start, end) {
  const a = html.indexOf(start);
  assert.ok(a >= 0, "missing source marker: " + start);
  const b = html.indexOf(end, a + start.length);
  assert.ok(b > a, "missing end marker: " + end);
  return html.slice(a, b);
}

test("large data URLs are tokenized into the legacy b:<hash> namespace", () => {
  const block = between("const tok=", "function sbChip(");
  assert.match(block, /const tok=v=>/);
  assert.match(block, /'b:'\+h53\(/);
  assert.match(block, /BLK\.set\(t,v\)/);
  assert.match(block, /BLN\.add\(t\)/);
  assert.match(block, /v\.length>2e4/);
  assert.match(block, /return'@@'\+t/);
});

test("KV sync uploads pending blobs before writing the KV row", () => {
  const block = between("async function sbPush(", "async function sbDownload(");
  assert.match(block, /for\(const t of toks\)\{await sbUpload\(t\);SB\.m\.bl\[t\]=1\}/);
  assert.match(block, /\/rest\/v1\/kv/);
});

test("legacy Storage object path and upsert behavior remain explicit", () => {
  const block = between("async function sbUpload(", "async function sbDownload(");
  assert.match(block, /\/storage\/v1\/object\/docs\//);
  assert.match(block, /t\.replace\(':','\/'\)/);
  assert.match(block, /'x-upsert':'true'/);
});

test("legacy download uses a short-lived signed URL and KV fallback", () => {
  const download = between("async function sbDownload(", "const RT=");
  assert.match(download, /object\/sign\/docs/);
  assert.match(download, /expiresIn:120/);
  const resolve = between("async function blobIn(", "const idf=");
  assert.match(resolve, /@@b:\[0-9a-z\]\+/);
  assert.match(resolve, /await sbDownload\(t\)/);
  assert.match(resolve, /\/rest\/v1\/kv\?key=eq\./);
});

test("current source preserves broad image compatibility at file pickers", () => {
  assert.match(html, /id="wizFile" accept="image\/\*"/);
  assert.match(html, /id="wizDocFile" accept="image\/\*,application\/pdf"/);
  assert.match(html, /id="pProof" accept="image\/\*,application\/pdf"/);
  assert.match(html, /accept="image\/\*,application\/pdf" data-id=/);
});

test("payment proof keeps the existing 900 KB PDF cap and raster image path", () => {
  const proof = between("async function proofRead(", "{const pf=payForm;");
  assert.match(proof, /f\.type==='application\/pdf'/);
  assert.match(proof, /f\.size>9e5/);
  assert.ok(proof.includes("!/^image\\//.test(f.type)"));
  assert.match(proof, /shrink\(d,1100/);
});
