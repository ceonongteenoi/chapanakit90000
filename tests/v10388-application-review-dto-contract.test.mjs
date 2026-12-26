import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const sql = await readFile(new URL("./postgres/v10388-audited-application-review-dto.sql", import.meta.url), "utf8");
const dto = await readFile(new URL("../supabase/functions/_shared/application-read-dto.ts", import.meta.url), "utf8");

test("review DTO RPC requires a current active Admin or permissioned same-tambon Registrar", () => {
  assert.match(sql, /auth\.uid\(\)/);
  assert.match(sql, /p\.is_active/);
  assert.match(sql, /v_role='registrar' and coalesce\(v_can_read,false\)/);
  assert.match(sql, /v_profile_tambon is distinct from v_app\.tambon_id/);
  assert.match(sql, /for share/);
});

test("review DTO RPC records allow and deny decisions without exposing audit table", () => {
  assert.match(sql, /create table v10388_fixture\.application_review_audit/);
  assert.match(sql, /insert into v10388_fixture\.application_review_audit/);
  assert.match(sql, /revoke all on all tables in schema v10388_fixture from public,anon,authenticated,service_role/);
  assert.match(sql, /grant execute on function public\.v10388_read_application_review_dto\(uuid,uuid\)\s+to authenticated/);
});

test("SQL DTO allowlist aligns with the reviewed TypeScript DTO fields", () => {
  for (const field of [
    "applicationNo", "submittedAt", "decidedAt", "createdAt", "updatedAt",
    "firstName", "lastName", "birthDate", "addressLine", "idCardExpiry",
    "idCardLast4", "funds", "beneficiaries", "fullName", "relationship",
    "pairApplicant",
  ]) {
    assert.ok(sql.includes("'" + field + "'"), "SQL DTO missing " + field);
    assert.ok(dto.includes(field), "TypeScript DTO missing " + field);
  }
});

test("SQL DTO masks applicant and beneficiary IDs and excludes raw payload fields", () => {
  assert.match(sql, /right\(regexp_replace\(coalesce\(v_data->>'idc'/);
  assert.match(sql, /right\(regexp_replace\(coalesce\(b->>'idc'/);
  const dtoBuilder = sql.slice(sql.indexOf("v_dto:=jsonb_build_object"), sql.indexOf("return jsonb_build_object('status','allowed','dto',v_dto)"));
  for (const forbidden of ["idc", "health", "card", "docs", "signature", "ocrRaw", "arbitrarySecret", "applicant_data"]) {
    assert.equal(dtoBuilder.includes("'" + forbidden + "'"), false, "DTO builder contains forbidden field " + forbidden);
  }
});
