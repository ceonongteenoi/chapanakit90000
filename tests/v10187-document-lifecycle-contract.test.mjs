import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const core = await readFile(new URL("../supabase/migrations/20261129150434_v67_core_schema_and_rls.sql", import.meta.url), "utf8");
const html = await readFile(new URL("../index.html", import.meta.url), "utf8");

test("normalized document metadata has exactly one parent and cascading parent foreign keys", () => {
  const start = core.indexOf("create table if not exists public.v67_documents");
  assert.ok(start >= 0);
  const end = core.indexOf("\n);", start);
  assert.ok(end > start);
  const table = core.slice(start, end);
  assert.match(table, /member_id uuid references public\.v67_members\(id\) on delete cascade/i);
  assert.match(table, /application_id uuid references public\.v67_applications\(id\) on delete cascade/i);
  assert.match(table, /claim_id uuid references public\.v67_claims\(id\) on delete cascade/i);
  assert.match(table, /check\s*\(num_nonnulls\(member_id,application_id,claim_id\)=1\)/i);
});

test("metadata stores object coordinates but schema does not declare a lifecycle state", () => {
  const start = core.indexOf("create table if not exists public.v67_documents");
  const end = core.indexOf("\n);", start);
  const table = core.slice(start, end);
  assert.match(table, /storage_bucket text not null/);
  assert.match(table, /storage_path text not null/);
  assert.match(table, /mime_type text/);
  assert.match(table, /file_size bigint/);
  assert.doesNotMatch(table, /\bstatus\b|\blifecycle_state\b|\bdeleted_at\b/i);
});

test("legacy Storage flow remains in content-addressed namespace and separate from metadata CRUD", () => {
  assert.match(html, /async function sbUpload\(t\)/);
  assert.match(html, /async function sbDownload\(t\)/);
  assert.match(html, /\/storage\/v1\/object\/docs\//);
  assert.match(html, /\/storage\/v1\/object\/sign\/docs\//);
  assert.doesNotMatch(html, /\/rest\/v1\/v67_documents/);
  assert.doesNotMatch(html, /\.from\(['"]v67_documents['"]\)/);
});

test("source does not implement a Storage cleanup outbox for parent cascades", () => {
  assert.doesNotMatch(core, /document_storage_cleanup|storage_cleanup_outbox|document_delete_outbox/i);
});
