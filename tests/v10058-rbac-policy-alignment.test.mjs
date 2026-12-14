import test from "node:test";
import assert from "node:assert/strict";
import { canAccessFundAction, resolveFundAccess } from "../src/access/fund-access-policy.mjs";

const baseProfile = {
  user_id: "registrar-1",
  app_role: "registrar",
  tambon_id: "tambon-a",
  permission_overrides: {},
  is_active: true,
};
const funds = [
  { id: "central", fund_code: "CENTRAL", is_active: true, tambon_id: null },
  { id: "lad", fund_code: "LAD_BUA_KHAO", is_active: true, tambon_id: null },
  { id: "local-a", fund_code: "LOCAL_A", is_active: true, tambon_id: "tambon-a" },
  { id: "local-b", fund_code: "LOCAL_B", is_active: true, tambon_id: "tambon-b" },
  { id: "ban-lao", fund_code: "BAN_LAO", is_active: true, tambon_id: "tambon-a" },
  { id: "nong-bua", fund_code: "NONG_BUA", is_active: true, tambon_id: "tambon-a" },
  { id: "inactive", fund_code: "PA_FAEK", is_active: false, tambon_id: "tambon-a" },
];

test("V100.58: role defaults and tambon scope remain least-privilege", () => {
  const access = resolveFundAccess({ profile: baseProfile, funds, assignments: [] });
  assert.equal(access.ok, true);
  assert.deepEqual(access.funds.map((entry) => entry.fundId), ["local-a"]);
  assert.equal(canAccessFundAction(access, "local-a", "applications.create"), true);
  assert.equal(canAccessFundAction(access, "local-a", "payments.create"), false);
  assert.equal(canAccessFundAction(access, "local-b", "applications.create"), false);
});

test("V100.58: legacy permission overrides are applied before fund grants", () => {
  const profile = {
    ...baseProfile,
    permission_overrides: {
      "applications.create": false,
      "payments.create": true,
    },
  };
  const assignments = [{
    user_id: "registrar-1",
    fund_id: "central",
    is_active: true,
    actions: ["applications.create", "payments.create"],
  }];
  const access = resolveFundAccess({ profile, funds, assignments });
  assert.equal(canAccessFundAction(access, "central", "applications.create"), false);
  assert.equal(canAccessFundAction(access, "central", "payments.create"), true);
});

test("V100.58: central and Lad Bua Khao require explicit grants", () => {
  const access = resolveFundAccess({ profile: baseProfile, funds, assignments: [] });
  assert.equal(canAccessFundAction(access, "central", "applications.create"), false);
  assert.equal(canAccessFundAction(access, "lad", "applications.create"), false);
});

test("V100.58: explicit grants cannot expand role permissions", () => {
  const assignments = [{
    user_id: "registrar-1",
    fund_id: "central",
    is_active: true,
    actions: ["applications.create", "payments.create"],
  }];
  const access = resolveFundAccess({ profile: baseProfile, funds, assignments });
  assert.equal(canAccessFundAction(access, "central", "applications.create"), true);
  assert.equal(canAccessFundAction(access, "central", "payments.create"), false);
});

test("V100.58: supplementary and inactive funds are excluded from all new access", () => {
  const admin = { ...baseProfile, app_role: "admin", tambon_id: null };
  const access = resolveFundAccess({ profile: admin, funds, assignments: [] });
  assert.deepEqual(access.funds.map((entry) => entry.fundId), ["central", "lad", "local-a", "local-b"]);
});

test("V100.58: malformed permission overrides fail closed", () => {
  const profile = { ...baseProfile, permission_overrides: { "unknown.permission": true } };
  const access = resolveFundAccess({ profile, funds, assignments: [] });
  assert.equal(access.ok, false);
});
