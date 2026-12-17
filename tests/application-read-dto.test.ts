import test from "node:test";
import assert from "node:assert/strict";
import {
  toApplicationReview,
  toApplicationSummary,
} from "../supabase/functions/_shared/application-read-dto.ts";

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
    tambon: "ตัวอย่าง",
    houseNo: "99/9",
    idc: "3700501101568",
    funds: ["fund-a"],
    health: { allergy: true, other: false },
    beneficiaries: [{ prefix: "นาง", name: "ผู้รับผลประโยชน์", rel: "บุตร", phone: "0811111111" }],
    card: { dataUrl: "data:image/png;base64,SECRET" },
    docs: [{ dataUrl: "data:application/pdf;base64,SECRET" }],
    ocrRaw: "SENSITIVE OCR PAYLOAD",
    arbitrarySecret: "DO NOT RETURN",
  },
};

test("summary DTO never includes applicant_data or personal fields", () => {
  const dto = toApplicationSummary(row);
  assert.equal(dto.id, "app-1");
  assert.equal("applicant_data" in dto, false);
  assert.equal("applicant" in dto, false);
  assert.equal("idc" in dto, false);
});

test("Admin review DTO is allowlisted, masks ID card, and excludes health data", () => {
  const dto = toApplicationReview(row, { role: "admin", permissions: [], tambonId: null });
  assert.ok(dto);
  assert.equal(dto.applicant.idCardLast4, "1568");
  assert.equal("idc" in dto.applicant, false);
  assert.deepEqual(dto.funds, ["fund-a"]);
  assert.equal(dto.beneficiaries.length, 1);
  assert.equal("healthFlags" in dto, false);
  assert.equal(JSON.stringify(dto).includes("allergy"), false);
  assert.equal(JSON.stringify(dto).includes("SECRET"), false);
  assert.equal(JSON.stringify(dto).includes("arbitrarySecret"), false);
  assert.equal(JSON.stringify(dto).includes("ocrRaw"), false);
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
  assert.deepEqual(dto.funds, []);
  assert.deepEqual(dto.beneficiaries, []);
});

test("formatted ID card is normalized before exposing only last four digits", () => {
  const dto = toApplicationReview(
    { ...row, applicant_data: { ...row.applicant_data, idc: "3-7005-01101-56-8" } },
    { role: "admin", permissions: [], tambonId: null },
  );
  assert.ok(dto);
  assert.equal(dto.applicant.idCardLast4, "1568");
  assert.equal(JSON.stringify(dto).includes("3700501101568"), false);
});

test("review DTO maps original application address and beneficiary fields", () => {
  const dto = toApplicationReview(
    { ...row, applicant_data: {
      ...row.applicant_data,
      houseNo: "12/3", moo: 4, soi: "สุขใจ", road: "เพชรเกษม",
      addr: "", district: "เมือง", province: "ราชบุรี",
      beneficiaries: [{ prefix: "นาง", name: "วิไล สุวรรณ", rel: "บุตร", phone: "0812345678", idc: "9999999999999" }],
    } },
    { role: "admin", permissions: [], tambonId: null },
  );
  assert.ok(dto);
  assert.equal(dto.applicant.addressLine, "12/3 หมู่ 4 สุขใจ เพชรเกษม เมือง ราชบุรี");
  assert.deepEqual(dto.beneficiaries, [{
    fullName: "นาง วิไล สุวรรณ",
    relationship: "บุตร",
    phone: "0812345678",
  }]);
  assert.equal(JSON.stringify(dto).includes("9999999999999"), false);
});
