import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const core = await readFile(new URL("../supabase/migrations/20261129150434_v67_core_schema_and_rls.sql", import.meta.url), "utf8");
const contract = await readFile(new URL("../docs/V10188-document-type-parent-compatibility-contract.md", import.meta.url), "utf8");

test("the five current wizard attachment kinds are preserved exactly", () => {
  assert.match(html, /const DKIND=\[\['card','รูปบัตรประชาชน'\],\['house','สำเนาทะเบียนบ้าน'\],\['med','ใบรับรองแพทย์'\],\['consent','หนังสือยินยอม PDPA'\],\['other','เอกสารอื่น'\]\]/);
  assert.match(html, /id="docKind"/);
  assert.match(html, /const kind=\(\$\('#docKind'\)\|\|\{\}\)\.value\|\|'other'/);
});

test("application wizard attachment metadata stays in W.docs and remains capped at five", () => {
  assert.match(html, /if\(W\.docs\.length>=5\)/);
  assert.match(html, /W\.docs\.push\(\{id:uid\('d'\),kind,name:file\.name,type:file\.type,size:file\.size,dataUrl:u,at:isoNow\(\)\}\)/);
});

test("intake card image is a separate W.card flow, not the wizard attachment kind", () => {
  assert.match(html, /CHG\.wizFile=async el=>[\s\S]*?W\.card=\{source:'upload',dataUrl:url/);
  assert.match(html, /CHG\.wizDocFile=async el=>[\s\S]*?W\.docs\.push/);
});

test("payment proofs remain attached to payment records in the legacy application flow", () => {
  assert.match(html, /p\.proof=pr/);
  assert.match(html, /p\.proof=await proofRead\(el\.files\[0\]\)/);
});

test("normalized document schema has only member, application, and claim parent columns", () => {
  const start = core.indexOf("create table if not exists public.v67_documents");
  assert.ok(start >= 0);
  const end = core.indexOf("\n);", start);
  assert.ok(end > start);
  const table = core.slice(start, end);
  for (const column of ["member_id uuid", "application_id uuid", "claim_id uuid"]) assert.ok(table.includes(column));
  assert.doesNotMatch(table, /payment_id/);
  assert.match(table, /num_nonnulls\(member_id,application_id,claim_id\)=1/);
});

test("application source has no normalized document CRUD or document_type writer", () => {
  assert.doesNotMatch(html, /\/rest\/v1\/v67_documents/);
  assert.doesNotMatch(html, /\.from\(['"]v67_documents['"]\)/);
  assert.doesNotMatch(html, /document_type/);
});

test("contract gates all five kinds to application parent and keeps other flows separate", () => {
  for (const kind of ["card", "house", "med", "consent", "other"]) {
    assert.ok(contract.includes("| " + kind + " |"));
  }
  assert.match(contract, /Payment proof[\s\S]*?payment_id/i);
  assert.match(contract, /Intake card image[\s\S]*?W\.card/i);
  assert.match(contract, /Legacy blobs[\s\S]*?docs\/b\//i);
});
