import test from "node:test";
import assert from "node:assert/strict";
import { canAccessFundAction, resolveFundAccess } from "../src/access/fund-access-policy.mjs";

const profile = { user_id:"staff-1", app_role:"registrar", tambon_id:"tambon-a", permission_overrides:{}, is_active:true };
const funds = [
  { id:"f-central", fund_code:"CENTRAL", is_active:true, tambon_id:null },
  { id:"f-lad", fund_code:"LAD_BUA_KHAO", is_active:true, tambon_id:null },
  { id:"f-local-a", fund_code:"LOCAL_A", is_active:true, tambon_id:"tambon-a" },
  { id:"f-local-b", fund_code:"LOCAL_B", is_active:true, tambon_id:"tambon-b" },
  { id:"f-ban-lao", fund_code:"BAN_LAO", is_active:true, tambon_id:"tambon-a" },
  { id:"f-inactive", fund_code:"PA_FAEK", is_active:false, tambon_id:"tambon-a" },
];

test("registrar gets only local funds in assigned tambon by default", () => {
  const result = resolveFundAccess({ profile, funds, assignments:[] });
  assert.equal(result.ok, true);
  assert.deepEqual(result.funds.map((f) => f.fundId), ["f-local-a"]);
  assert.equal(canAccessFundAction(result, "f-local-a", "applications.create"), true);
  assert.equal(canAccessFundAction(result, "f-local-a", "payments.create"), false);
});

test("central and Lad Bua Khao require explicit account-level grants", () => {
  const result = resolveFundAccess({ profile, funds, assignments:[{ user_id:"staff-1", fund_id:"f-central", is_active:true, actions:["applications.read","applications.create"] }] });
  assert.equal(canAccessFundAction(result, "f-central", "applications.create"), true);
  assert.equal(canAccessFundAction(result, "f-lad", "applications.create"), false);
});

test("explicit grants cannot exceed the user's role permissions", () => {
  const result = resolveFundAccess({ profile, funds, assignments:[{ user_id:"staff-1", fund_id:"f-central", is_active:true, actions:["payments.create","applications.create"] }] });
  assert.equal(canAccessFundAction(result, "f-central", "applications.create"), true);
  assert.equal(canAccessFundAction(result, "f-central", "payments.create"), false);
});

test("permission overrides can narrow role actions", () => {
  const result = resolveFundAccess({ profile:{ ...profile, permission_overrides:{ "applications.create":false } }, funds, assignments:[] });
  assert.equal(canAccessFundAction(result, "f-local-a", "applications.create"), false);
  assert.equal(canAccessFundAction(result, "f-local-a", "members.read"), true);
});

test("admin sees active eligible funds; supplementary and inactive funds remain excluded", () => {
  const result = resolveFundAccess({ profile:{ ...profile, app_role:"admin", tambon_id:null }, funds, assignments:[] });
  assert.deepEqual(result.funds.map((f) => f.fundId), ["f-central","f-lad","f-local-a","f-local-b"]);
});

test("invalid profile, unknown role, malformed override and invalid action fail closed", () => {
  assert.equal(resolveFundAccess({ profile:{ ...profile, is_active:false }, funds, assignments:[] }).ok, false);
  assert.equal(resolveFundAccess({ profile:{ ...profile, app_role:"unknown" }, funds, assignments:[] }).ok, false);
  assert.equal(resolveFundAccess({ profile:{ ...profile, permission_overrides:{ "applications.create":"yes" } }, funds, assignments:[] }).ok, false);
  const result = resolveFundAccess({ profile, funds, assignments:[] });
  assert.equal(canAccessFundAction(result, "f-local-a", "invalid.action"), false);
});

test("assignments belonging to another account do not grant access", () => {
  const result = resolveFundAccess({ profile, funds, assignments:[{ user_id:"other", fund_id:"f-central", is_active:true, actions:["applications.create"] }] });
  assert.equal(canAccessFundAction(result, "f-central", "applications.create"), false);
});
