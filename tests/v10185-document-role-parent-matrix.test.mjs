import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const core = await read("../supabase/migrations/20261129150434_v67_core_schema_and_rls.sql");
const scoped = await read("../supabase/migrations/20261201023034_v70_scope_member_requests_and_document_uploads.sql");
const latestHelper = await read("../supabase/migrations/20261216031204_v10115_approval_guard_admin_takeover_audit_v2.sql");

function policyBlock(source, name) {
  const start = source.indexOf(`create policy ${name}`);
  assert.ok(start >= 0, `missing policy ${name}`);
  const end = source.indexOf(";", start);
  assert.ok(end > start, `unterminated policy ${name}`);
  return source.slice(start, end + 1);
}

test("latest permission helper keeps Admin unconditional and non-Admin overrides fail closed", () => {
  assert.match(latestHelper, /when p\.app_role = 'admin' then true[\s\S]*?when p\.permission_overrides \? permission_key then[\s\S]*?else false/i);
  assert.match(latestHelper, /where p\.user_id = \(select auth\.uid\(\)\) and p\.is_active = true/i);
});

test("document metadata requires exactly one parent reference", () => {
  assert.match(core, /check\s*\(num_nonnulls\(member_id,application_id,claim_id\)=1\)/i);
});

test("metadata SELECT remains explicit Admin, Executive, Auditor, or own member-parent only", () => {
  const readPolicy = policyBlock(core, "v67_documents_read");
  assert.match(readPolicy, /private\.v67_profile_role\(\) in \('admin','executive','auditor'\)/);
  assert.match(readPolicy, /member_id=private\.v67_profile_member\(\)/);
  assert.doesNotMatch(readPolicy, /'registrar'|'treasurer'|'collector'/);
  assert.doesNotMatch(readPolicy, /v67_has_permission\('documents\.read'\)/);
});

test("Admin insert branch is broad while Registrar requires documents.create", () => {
  const insertPolicy = policyBlock(scoped, "v67_documents_insert");
  assert.match(insertPolicy, /private\.v67_profile_role\(\) = 'admin'/);
  const registrarAt = insertPolicy.indexOf("private.v67_profile_role() = 'registrar'");
  const treasurerAt = insertPolicy.indexOf("private.v67_profile_role() = 'treasurer'");
  assert.ok(registrarAt >= 0 && treasurerAt > registrarAt);
  const registrar = insertPolicy.slice(registrarAt, treasurerAt);
  assert.match(registrar, /v67_has_permission\('documents\.create'\)/);
});

test("Treasurer insert uses broad OR permission gate across all three parent types", () => {
  const insertPolicy = policyBlock(scoped, "v67_documents_insert");
  const treasurerAt = insertPolicy.indexOf("private.v67_profile_role() = 'treasurer'");
  assert.ok(treasurerAt >= 0);
  const branch = insertPolicy.slice(treasurerAt);
  assert.match(branch, /v67_has_permission\('expenses\.create'\)\s*or\s*private\.v67_has_permission\('claims\.read'\)/);
  for (const parent of ["member_id", "application_id", "claim_id"]) {
    assert.match(branch, new RegExp(parent + " is not null"));
  }
  assert.doesNotMatch(branch, /document_type\s*(=|in\s*\()/i);
});

test("Registrar and Treasurer parent branches each enforce same-profile-tambon checks", () => {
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

test("normalized metadata policy remains separate from legacy Storage object policies", () => {
  assert.match(core, /create table if not exists public\.v67_documents/i);
  assert.doesNotMatch(core, /create policy[\s\S]{0,160}on storage\.objects/i);
});
