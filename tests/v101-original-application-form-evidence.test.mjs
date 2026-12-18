import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const spec = await readFile(new URL("../docs/v101-original-application-form-evidence.md", import.meta.url), "utf8");

test("the original special-case form is attributed only to its explicitly named funeral group", () => {
  assert.match(spec, /ใบสมัครฉบับที่ 3\/2569 \(กรณีพิเศษ\)/);
  assert.match(spec, /กลุ่มฌาปนกิจ 90,000 บาท 4 ตำบล/);
  assert.match(spec, /specific special-case form belongs to the named four-tambon funeral group/);
});

test("the printed application period is preserved as evidence, not treated as a permanent rule", () => {
  assert.match(spec, /1 August 2569 through 31 January 2570/);
  assert.match(spec, /does not prove that the printed application window was extended/);
});

test("the printed group name is not treated as a database fund key", () => {
  assert.match(spec, /does not identify a database `fund_id`/);
  assert.match(spec, /not as a complete application-type-to-fund mapping table/);
  assert.match(spec, /Do not backfill `fund_id` from this evidence alone/);
});

test("the form evidence cannot be generalized to other funds or the welfare collection fund", () => {
  assert.match(spec, /does not establish a mapping for any other fund, including the welfare fund/);
  assert.match(spec, /every distinct approved application form\/edition and its owning fund/);
});

test("no member-level personal data is copied into the repository evidence register", () => {
  assert.match(spec, /No applicant names, national ID numbers, beneficiary details, addresses, telephone numbers, signatures/);
});

test("application writes remain disabled pending complete mapping and safety gates", () => {
  assert.match(spec, /Application writes remain disabled/);
  assert.match(spec, /legacy rows are reconciled without guessing/);
});
