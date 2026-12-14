import test from "node:test";
import assert from "node:assert/strict";
import { separateApplicationIdentity } from "../src/applications/identity-payload-guard.mjs";

test("separates applicant and beneficiary national IDs from public JSON", () => {
  const result = separateApplicationIdentity({
    idc: "1234567890123",
    prefix: "นาย",
    first: "ทดสอบ",
    last: "ระบบ",
    dob: "1990-01-01",
    funds: ["CENTRAL"],
    internalSecret: "must-not-pass",
    beneficiaries: [
      { name: "ผู้รับผลประโยชน์", rel: "บุตร", idc: "9876543210987", phone: "0800000000" },
    ],
  });
  assert.equal(result.publicApplicantData.first, "ทดสอบ");
  assert.equal("idc" in result.publicApplicantData, false);
  assert.equal("internalSecret" in result.publicApplicantData, false);
  assert.equal("idc" in result.publicApplicantData.beneficiaries[0], false);
  assert.deepEqual(result.privateIdentityPayload, {
    applicantId: "1234567890123",
    beneficiaries: [{ index: 0, nationalId: "9876543210987" }],
  });
});

test("rejects malformed national IDs rather than silently discarding them", () => {
  assert.throws(() => separateApplicationIdentity({ idc: "123", beneficiaries: [] }));
  assert.throws(() => separateApplicationIdentity({
    beneficiaries: [{ name: "x", idc: "not-a-number" }],
  }));
});

test("uses an allowlist for public applicant data", () => {
  const result = separateApplicationIdentity({
    first: "ก",
    funds: ["CENTRAL"],
    arbitraryPrivateField: "do-not-persist",
    beneficiaries: [],
  });
  assert.deepEqual(Object.keys(result.publicApplicantData).sort(), ["beneficiaries", "first", "funds"]);
});

test("does not pass through nested identity fields in beneficiary records", () => {
  const result = separateApplicationIdentity({
    first: "ก",
    beneficiaries: [{ name: "ข", rel: "บุตร", idc: "1234567890123", passport: "secret" }],
  });
  assert.equal("passport" in result.publicApplicantData.beneficiaries[0], false);
  assert.equal("idc" in result.publicApplicantData.beneficiaries[0], false);
});
