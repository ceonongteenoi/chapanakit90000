import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const sql = await readFile(new URL("./postgres/v10389-audited-application-list-dto.sql", import.meta.url), "utf8");

test("application list DTO derives actor from auth.uid and rechecks active role and permission", () => {
  assert.match(sql, /auth\.uid\(\)/);
  assert.match(sql, /p\.is_active/);
  assert.match(sql, /v_role='registrar' and coalesce\(v_can_read,false\)/);
  assert.match(sql, /for share/);
});

test("Registrar list scope is derived server-side and cannot be overridden", () => {
  assert.match(sql, /v_effective_tambon:=v_profile_tambon/);
  assert.match(sql, /p_tambon_filter is distinct from v_profile_tambon/);
  assert.match(sql, /a\.tambon_id=v_effective_tambon/);
  assert.match(sql, /outside_tambon_scope/);
});

test("list DTO is explicitly minimized and excludes raw identity and arbitrary payloads", () => {
  for (const field of [
    "applicationNo", "status", "tambonId", "submittedAt", "createdAt",
    "updatedAt", "applicantName", "applicantIdLast4", "fundCount", "beneficiaryCount",
  ]) assert.ok(sql.includes("'" + field + "'"), "missing " + field);
  for (const forbidden of ["'phone'", "'dob'", "'address'", "'idc'", "'health'", "'card'", "'docs'", "'signature'", "'ocrRaw'"]) {
    assert.equal(sql.includes(forbidden), false, "SQL contains forbidden list field " + forbidden);
  }
  assert.match(sql, /limit v_limit/);
  assert.match(sql, /p_limit>100/);
});

test("list access and denials are audited without direct audit table access", () => {
  assert.match(sql, /create table v10389_fixture\.application_list_audit/);
  assert.match(sql, /insert into v10389_fixture\.application_list_audit/);
  assert.match(sql, /revoke all on all tables in schema v10389_fixture from public,anon,authenticated,service_role/);
  assert.match(sql, /grant execute on function public\.v10389_read_application_list_dto\(uuid,uuid,integer\)\s+to authenticated/);
  assert.match(sql, /decision='denied'/);
});
