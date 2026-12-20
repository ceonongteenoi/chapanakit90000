import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const core = await readFile(new URL("../supabase/migrations/20261129150434_v67_core_schema_and_rls.sql", import.meta.url), "utf8");

test("member intake image remains wizard card state, not a normalized document write", () => {
  assert.match(html, /CHG\.wizFile=async el=>[\s\S]*?W\.card=\{source:'upload',dataUrl:url/);
  assert.doesNotMatch(html, /wizFile[\s\S]{0,2500}v67_documents/);
});

test("application attachments are wizard-local metadata with a kind field", () => {
  assert.match(html, /CHG\.wizDocFile=async el=>[\s\S]*?W\.docs\.push\(\{id:uid\('d'\),kind,name:file\.name,type:file\.type,size:file\.size,dataUrl:u,at:isoNow\(\)\}\)/);
  assert.match(html, /const kind=\(\$\('#docKind'\)\|\|\{\}\)\.value\|\|'other'/);
});

test("payment proof at creation and late attachment bind to payment.proof", () => {
  assert.match(html, /if\(pr&&nw\.length\)\{nw\.forEach\(p=>p\.proof=pr\)/);
  assert.match(html, /A\.proofSave=async d=>[\s\S]*?p\.proof=await proofRead\(el\.files\[0\]\)/);
});

test("normalized document table has no payment parent column", () => {
  const start = core.indexOf("create table if not exists public.v67_documents");
  assert.ok(start >= 0);
  const end = core.indexOf("\n);", start);
  assert.ok(end > start);
  const table = core.slice(start, end);
  assert.match(table, /member_id uuid/);
  assert.match(table, /application_id uuid/);
  assert.match(table, /claim_id uuid/);
  assert.doesNotMatch(table, /payment_id/);
});

test("current application source does not implement normalized v67_documents CRUD", () => {
  assert.doesNotMatch(html, /\/rest\/v1\/v67_documents/);
  assert.doesNotMatch(html, /\.from\(['"]v67_documents['"]\)/);
  assert.doesNotMatch(html, /document_type/);
  const mentions = [...html.matchAll(/v67_documents/g)];
  assert.equal(mentions.length, 2, "only Admin Intelligence table/count labels should reference v67_documents");
  for (const match of mentions) {
    const context = html.slice(Math.max(0, match.index - 120), match.index + 120);
    assert.match(context, /เอกสารแนบ|v67_documents/);
  }
});

test("legacy blob upload and signed download remain separate from normalized metadata", () => {
  const uploadAt = html.indexOf("async function sbUpload(t)");
  const downloadAt = html.indexOf("async function sbDownload(t)");
  assert.ok(uploadAt >= 0 && downloadAt > uploadAt);
  const upload = html.slice(uploadAt, downloadAt);
  const download = html.slice(downloadAt, downloadAt + 1200);
  assert.ok(upload.includes("/storage/v1/object/docs/"));
  assert.ok(upload.includes("t.replace(':','/')"));
  assert.ok(download.includes("/storage/v1/object/sign/docs/"));
  assert.ok(download.includes("p"));
});
