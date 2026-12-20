import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const html = await read("../index.html");
const core = await read("../supabase/migrations/20261129150434_v67_core_schema_and_rls.sql");
const scoped = await read("../supabase/migrations/20261201023034_v70_scope_member_requests_and_document_uploads.sql");

test("legacy blob namespace remains content-addressed and separate from normalized document IDs", () => {
  assert.match(html, /async function sbUpload\(/);
  assert.match(html, /async function sbDownload\(/);
  assert.match(html, /replace\(':','\/'\)/);
  assert.match(html, /@@b:/);
  assert.match(core, /create table if not exists public\.v67_documents/);
  assert.match(core, /member_id uuid references public\.v67_members/);
  assert.match(core, /application_id uuid references public\.v67_applications/);
  assert.match(core, /claim_id uuid references public\.v67_claims/);
});

test("normalized document insert policy checks parent tambon for scoped staff", () => {
  assert.match(scoped, /create policy v67_documents_insert/);
  assert.match(scoped, /private\.v67_profile_role\(\) = 'registrar'/);
  assert.match(scoped, /private\.v67_profile_role\(\) = 'treasurer'/);
  assert.match(scoped, /m\.tambon_id = private\.v67_profile_tambon\(\)/);
  assert.match(scoped, /a\.tambon_id = private\.v67_profile_tambon\(\)/);
  assert.match(scoped, /c\.tambon_id = private\.v67_profile_tambon\(\)/);
});

test("no test claims that document-table RLS automatically protects Storage objects", () => {
  assert.match(core, /create policy v67_documents_read/);
  assert.match(core, /create policy v67_documents_insert/);
  // Storage authorization is a separate boundary; the source contract must not
  // silently treat a v67_documents policy as a storage.objects policy.
  assert.doesNotMatch(core, /create policy[^;]+on storage\.objects/is);
});
