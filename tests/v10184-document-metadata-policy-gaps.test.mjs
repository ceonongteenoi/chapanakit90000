import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const core = await read("../supabase/migrations/20261129150434_v67_core_schema_and_rls.sql");
const scoped = await read("../supabase/migrations/20261201023034_v70_scope_member_requests_and_document_uploads.sql");

function policyBlock(source, name) {
  const start = source.indexOf(`create policy ${name}`);
  assert.ok(start >= 0, `missing policy ${name}`);
  const end = source.indexOf(";", start);
  assert.ok(end > start, `unterminated policy ${name}`);
  return source.slice(start, end + 1);
}

test("normalized document metadata enforces exactly one parent reference", () => {
  assert.match(core, /check\s*\(num_nonnulls\(member_id,application_id,claim_id\)=1\)/i);
});

test("base metadata read policy does not explicitly grant Registrar or Treasurer", () => {
  const readPolicy = policyBlock(core, "v67_documents_read");
  assert.match(readPolicy, /'admin','executive','auditor'/);
  assert.doesNotMatch(readPolicy, /'registrar'|'treasurer'/);
  assert.match(readPolicy, /member_id=private\.v67_profile_member\(\)/);
});

test("Treasurer document insert branch uses broad OR permissions without document-type binding", () => {
  const insertPolicy = policyBlock(scoped, "v67_documents_insert");
  const treasurerAt = insertPolicy.indexOf("private.v67_profile_role() = 'treasurer'");
  assert.ok(treasurerAt >= 0);
  const treasurerBranch = insertPolicy.slice(treasurerAt);
  assert.match(treasurerBranch, /v67_has_permission\('expenses\.create'\)\s*or\s*private\.v67_has_permission\('claims\.read'\)/);
  assert.match(treasurerBranch, /member_id is not null/);
  assert.match(treasurerBranch, /application_id is not null/);
  assert.match(treasurerBranch, /claim_id is not null/);
  assert.doesNotMatch(treasurerBranch, /document_type\s*(=|in\s*\()/i);
});

test("Registrar and Treasurer scoped branches check parent tambon for each parent type", () => {
  const insertPolicy = policyBlock(scoped, "v67_documents_insert");
  for (const role of ["registrar", "treasurer"]) {
    const at = insertPolicy.indexOf(`private.v67_profile_role() = '${role}'`);
    assert.ok(at >= 0, `missing ${role} branch`);
    const nextRole = insertPolicy.indexOf("private.v67_profile_role() =", at + 1);
    const branch = insertPolicy.slice(at, nextRole < 0 ? undefined : nextRole);
    assert.match(branch, /m\.tambon_id = private\.v67_profile_tambon\(\)/);
    assert.match(branch, /a\.tambon_id = private\.v67_profile_tambon\(\)/);
    assert.match(branch, /c\.tambon_id = private\.v67_profile_tambon\(\)/);
  }
});
