import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { resolveApplicationCallerContext } from "../src/applications/authorization-contract.mjs";
import { isSupplementaryFund as isServerSupplementaryFund } from "../src/applications/fund-eligibility.mjs";
const require = createRequire(import.meta.url);
const { isSupplementaryFund, listApplicationFunds } = require("../src/applications/fund-eligibility.js");

test("identifies the two named supplementary funds without matching other welfare funds", () => {
  assert.equal(isSupplementaryFund({ id: "F2", name: "กองทุนเสริม บ้านเหล่า" }), true);
  assert.equal(isSupplementaryFund({ id: "F3", name: "กองทุนเสริม หนองบัว" }), true);
  assert.equal(isSupplementaryFund({ fund_code: "BAN_LAO", name: "กองทุนสวัสดิการบ้านเหล่า" }), true);
  assert.equal(isSupplementaryFund({ fund_code: "NONG_BUA", name: "กองทุนสวัสดิการหนองบัว" }), true);
  assert.equal(isSupplementaryFund({ id: "F5", name: "กองทุนสวัสดิการตำบลลาดบัวขาว" }), false);
  assert.equal(isSupplementaryFund({ id: "F1", name: "กองทุนกลาง ฌาปนกิจ 4 ตำบล" }), false);
  assert.equal(isServerSupplementaryFund({ fund_code: "BAN_LAO", name: "กองทุนเสริม บ้านเหล่า" }), true);
});

test("only active non-supplementary funds appear in new application choices", () => {
  const funds = [
    { id: "F1", name: "กองทุนกลาง ฌาปนกิจ 4 ตำบล", active: true },
    { id: "F2", name: "กองทุนเสริม บ้านเหล่า", active: true },
    { id: "F3", name: "กองทุนเสริม หนองบัว", active: true },
    { id: "F4", name: "กองทุนสวัสดิการ ป่าแฝก-ดอนตาล", active: false },
    { id: "F5", name: "กองทุนสวัสดิการตำบลลาดบัวขาว", active: true },
  ];
  assert.deepEqual(listApplicationFunds(funds).map((fund) => fund.id), ["F1", "F5"]);
  assert.equal(funds.length, 5, "the source catalog is not mutated");
});

test("server authorization rejects supplementary funds even if active and configured", () => {
  const result = resolveApplicationCallerContext({
    profile: { is_active: true, app_role: "registrar", tambon_id: "T1", permission_overrides: {} },
    targetTambonId: "T1", activeTambonIds: ["T1"],
    fundCatalog: [
      { id: "CENTRAL", name: "กองทุนกลาง ฌาปนกิจ 4 ตำบล", is_active: true },
      { id: "BAN_LAO", fund_code: "BAN_LAO", name: "กองทุนเสริม บ้านเหล่า", is_active: true },
      { id: "NONG_BUA", fund_code: "NONG_BUA", name: "กองทุนเสริม หนองบัว", is_active: true },
      { id: "LAD_BUA_KHAO", name: "กองทุนสวัสดิการตำบลลาดบัวขาว", is_active: true },
    ],
    configuredAuthorizedFundIds: ["CENTRAL", "BAN_LAO", "NONG_BUA", "LAD_BUA_KHAO"],
  });
  assert.equal(result.ok, false);
  assert.equal(result.error.code, "STALE_FUND_POLICY");
});

test("server authorization continues to allow the central and Lad Bua Khao funds", () => {
  const result = resolveApplicationCallerContext({
    profile: { is_active: true, app_role: "registrar", tambon_id: "T1", permission_overrides: {} },
    targetTambonId: "T1", activeTambonIds: ["T1"],
    fundCatalog: [
      { id: "CENTRAL", name: "กองทุนกลาง ฌาปนกิจ 4 ตำบล", is_active: true },
      { id: "LAD_BUA_KHAO", name: "กองทุนสวัสดิการตำบลลาดบัวขาว", is_active: true },
    ],
    configuredAuthorizedFundIds: ["CENTRAL", "LAD_BUA_KHAO"],
  });
  assert.equal(result.ok, true);
  assert.deepEqual(result.value.authorizedFundIds, ["CENTRAL", "LAD_BUA_KHAO"]);
});

test("new member and application UI use the shared eligibility helper", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.ok(html.includes("V100ApplicationFundEligibility.listApplicationFunds(S.funds)"));
  assert.ok(html.includes("V100ApplicationFundEligibility.isSupplementaryFund(S.funds.find"));
  assert.ok(html.includes("fund-eligibility.js"));
});
