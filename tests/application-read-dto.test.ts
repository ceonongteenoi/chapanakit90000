import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  toApplicationReview,
  toApplicationSummary,
} from "../supabase/functions/_shared/application-read-dto.ts";

const indexHtml = readFileSync(fileURLToPath(new URL("../index.html", import.meta.url)), "utf8");

const row = {
  id: "app-1",
  application_no: "APP-0001",
  applicant_member_id: null,
  tambon_id: "tambon-a",
  status: "submitted",
  submitted_at: "2026-12-17T00:00:00Z",
  decided_at: null,
  decision_note: null,
  created_at: "2026-12-17T00:00:00Z",
  updated_at: "2026-12-17T00:00:00Z",
  applicant_data: {
    prefix: "นาย",
    first: "สมชาย",
    last: "ใจดี",
    dob: "2520-01-15",
    phone: "0800000000",
    tambon: "บ้านหวาย",
    houseNo: "99/9",
    moo: 2,
    soi: "สุขใจ",
    road: "ถนนหลัก",
    addr: "ใกล้วัด",
    district: "ตัวอย่าง",
    province: "ราชบุรี",
    nationality: "ไทย",
    spouse: "นางสมหญิง ใจดี",
    idExpiry: "2030-01-01",
    idc: "3700501101568",
    funds: ["fund-a"],
    health: { allergy: true, other: false },
    beneficiaries: [{
      prefix: "นาง",
      name: "ผู้รับผลประโยชน์",
      rel: "บุตร",
      phone: "0811111111",
      addr: "บ้านเลขที่ 1",
      age: 24,
      idc: "1101700203456",
      pairApplicant: true,
    }],
    card: { dataUrl: "data:image/png;base64:SECRET" },
    docs: [{ dataUrl: "data:application/pdf;base64:SECRET" }],
    signature: "data:image/png;base64:SIGNATURE",
    ocrRaw: "SENSITIVE OCR PAYLOAD",
    arbitrarySecret: "DO NOT RETURN",
  },
};

test("real intake form contract remains aligned with the review mapper", () => {
  for (const key of [
    "idc", "idExpiry", "prefix", "first", "last", "dob", "spouse",
    "nationality", "houseNo", "moo", "soi", "road", "tambon",
    "district", "province", "phone", "addr", "funds", "health",
  ]) {
    assert.ok(indexHtml.includes(`data-w="${key}"`) || indexHtml.includes(`data-wf="${key}"`), `missing intake field ${key}`);
  }
  for (const key of ["prefix", "name", "addr", "rel", "phone", "age", "idc", "pairApplicant"]) {
    assert.ok(indexHtml.includes(`data-b="${key}"`), `missing beneficiary field ${key}`);
  }
  assert.ok(indexHtml.includes("d.beneficiaries=readBenes()"), "beneficiary collection contract changed");
});

test("summary DTO never includes applicant_data or personal fields", () => {
  const dto = toApplicationSummary(row);
  assert.equal(dto.id, "app-1");
  assert.equal("applicant_data" in dto, false);
  assert.equal("applicant" in dto, false);
  assert.equal("idc" in dto, false);
});

test("Admin review DTO maps real applicant and beneficiary fields with ID masking", () => {
  const dto = toApplicationReview(row, { role: "admin", permissions: [], tambonId: null });
  assert.ok(dto);
  assert.equal(dto.applicant.firstName, "สมชาย");
  assert.equal(dto.applicant.idCardExpiry, "2030-01-01");
  assert.equal(dto.applicant.idCardLast4, "1568");
  assert.equal(dto.applicant.addressLine, "99/9 หมู่ 2 สุขใจ ถนนหลัก ใกล้วัด ตัวอย่าง ราชบุรี");
  assert.equal(dto.applicant.nationality, "ไทย");
  assert.equal(dto.applicant.spouse, "นางสมหญิง ใจดี");
  assert.deepEqual(dto.funds, ["fund-a"]);
  assert.deepEqual(dto.beneficiaries, [{
    fullName: "นาง ผู้รับผลประโยชน์",
    relationship: "บุตร",
    address: "บ้านเลขที่ 1",
    age: "24",
    idCardLast4: "3456",
    phone: "0811111111",
    pairApplicant: true,
  }]);
  const serialized = JSON.stringify(dto);
  for (const secret of ["3700501101568", "1101700203456", "SECRET", "SIGNATURE", "SENSITIVE OCR", "arbitrarySecret", "healthFlags"]) {
    assert.equal(serialized.includes(secret), false, `review DTO leaked ${secret}`);
  }
  assert.equal("healthFlags" in dto, false, "health answers must not be exposed in the first review DTO");
});

test("Registrar review DTO requires explicit permission and same tambon", () => {
  assert.equal(
    toApplicationReview(row, { role: "registrar", permissions: [], tambonId: "tambon-a" }),
    null,
  );
  assert.equal(
    toApplicationReview(row, { role: "registrar", permissions: ["applications.read"], tambonId: "tambon-b" }),
    null,
  );
  assert.ok(
    toApplicationReview(row, { role: "registrar", permissions: ["applications.read"], tambonId: "tambon-a" }),
  );
});

test("Executive and Auditor receive summary only, not the PII review DTO", () => {
  for (const role of ["executive", "auditor", "treasurer", "member", "unknown"]) {
    assert.equal(
      toApplicationReview(row, { role, permissions: ["applications.read"], tambonId: "tambon-a" }),
      null,
    );
  }
});

test("malformed applicant_data fails closed to empty allowlisted fields", () => {
  const dto = toApplicationReview(
    { ...row, applicant_data: null },
    { role: "admin", permissions: [], tambonId: null },
  );
  assert.ok(dto);
  assert.equal(dto.applicant.firstName, null);
  assert.equal(dto.applicant.idCardLast4, null);
  assert.equal(dto.applicant.idCardExpiry, null);
  assert.deepEqual(dto.funds, []);
  assert.deepEqual(dto.beneficiaries, []);
});

test("malformed beneficiary entries and partial ID values are safely omitted or masked", () => {
  const dto = toApplicationReview(
    { ...row, applicant_data: { idc: "123", beneficiaries: [null, "bad", { name: "ผู้รับ", idc: "123" }] } },
    { role: "admin", permissions: [], tambonId: null },
  );
  assert.ok(dto);
  assert.equal(dto.applicant.idCardLast4, null);
  assert.equal(dto.beneficiaries.length, 1);
  assert.equal(dto.beneficiaries[0].idCardLast4, null);
  assert.equal(dto.beneficiaries[0].fullName, "ผู้รับ");
});
