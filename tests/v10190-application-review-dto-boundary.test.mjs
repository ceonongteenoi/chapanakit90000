import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(
  new URL("../supabase/functions/_shared/application-read-dto.ts", import.meta.url),
  "utf8",
);

test("application review DTO is an explicit allowlist and not raw applicant_data", () => {
  const dto = source.match(/export type ApplicationReviewDto = ApplicationSummaryDto & \{([\s\S]*?)\n\};/);
  assert.ok(dto, "review DTO contract must remain explicit");
  for (const field of ["prefix", "firstName", "lastName", "birthDate", "phone", "addressLine", "idCardLast4", "funds", "beneficiaries"]) {
    assert.match(dto[1], new RegExp("\\b" + field + "\\b"), field);
  }
  assert.doesNotMatch(dto[1], /applicant_data|health|signature|ocr|attachment|documentUrl|fullIdCard/i);
});

test("review mapper requires Admin or same-tambon Registrar with applications.read", () => {
  assert.match(source, /const isAdmin = actor\.role === "admin"/);
  assert.match(source, /actor\.role === "registrar"/);
  assert.match(source, /actor\.permissions\.includes\("applications\.read"\)/);
  assert.match(source, /actor\.tambonId === row\.tambon_id/);
  assert.match(source, /if \(!isAdmin && !isScopedRegistrar\) return null/);
});

test("review mapper bounds beneficiary count and masks identity numbers", () => {
  assert.match(source, /data\.beneficiaries\.slice\(0, 10\)/);
  assert.match(source, /idCardLast4: last4\(b\.idc\)/);
  assert.match(source, /idCardLast4: last4\(data\.idc\)/);
});

test("summary DTO does not expose applicant data", () => {
  const summary = source.match(/export type ApplicationSummaryDto = \{([\s\S]*?)\n\};/);
  assert.ok(summary);
  assert.doesNotMatch(summary[1], /applicant_data|phone|address|beneficiar|health|signature|ocr/i);
});

test("mapper documentation explicitly says authorization and audit are external requirements", () => {
  assert.match(source, /not an authorization boundary/i);
  assert.match(source, /authorize and audit the read before returning this DTO/i);
});
