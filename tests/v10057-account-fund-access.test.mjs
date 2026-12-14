import test from "node:test";
import assert from "node:assert/strict";
import { canAccessFundAction, resolveFundAccess } from "../src/access/fund-access-policy.mjs";

const profile = { user_id:"staff-1", app_role:"registrar", tambon_id:"tambon-a", permission_overrides:{}, is_active:true };
const funds = [
  { id:"f-central", fund_code:"CENTRAL", is_active:true, tambon_id:null },
  { id:"f-lad", fund_code:"LAD_BUA_KHAO", is_active:true, tambon_id:null },
  { id:"f-local-a", fund_code:"LOCAL_A", is_active:true, tambon_id:"tambon-a" },
  { id:"f-local-b", fund_code:"LOCAL_B", is_active:true, tambon_id:"tambon-b" },
  { id:"f-ban-lao", fund_code:"BAN_LAO", name:"กองทุนเสริม บ้านเหล่า", is_active:true, tambon_id:"tambon-a" },
  { id:"f-nong-bua", fund_code:"NONG_BUA", is_active:true, tambon_id:"tambon-a" },
  { id:"f-inactive", fund_code:"PA_FAEK", is_active:false, tambon_id:"tambon-a" },
];

test("registrar local scope and action defaults match the existing website role", () => {
  const result = resolveFundAccess({ profile, funds, assignments:[] });
  assert.equal(result.ok, true);
  assert.deepEqual(result.funds.map((f) => f.fundId), ["f-local-a"]);
  assert.equal(canAccessFundAction(result, "f-local-a", "applications.create"), true);
  assert.equal(canAccessFundAction(result, "f-local-a", "documents.read"), true);
  assert.equal(canAccessFundAction(result, "f-local-a", "payments.create"), false);
  assert.equal(canAccessFundAction(result, "f-local-a", "audit.read"), false);
});

test("central and Lad Bua Khao require explicit account-level grants", () => {
  const result = resolveFundAccess({ profile, funds, assignments:[{ user_id:"staff-1", fund_id:"f-central", is_active:true, actions:["applications.read","applications.create"] }] });
  assert.equal(canAccessFundAction(result, "f-central", "applications.create"), true);
  assert.equal(canAccessFundAction(result, "f-lad", "applications.create"), false);
});

test("explicit fund grants cannot exceed the existing role's action set", () => {
  const result = resolveFundAccess({ profile, funds, assignments:[{ user_id:"staff-1", fund_id:"f-central", is_active:true, actions:["payments.create","applications.create"] }] });
  assert.equal(canAccessFundAction(result, "f-central", "applications.create"), true);
  assert.equal(canAccessFundAction(result, "f-central", "payments.create"), true);
});

test("existing v67_profiles override keys are honored", () => {
  const result = resolveFundAccess({
    profile:{ ...profile, permission_overrides:{ "applications.create":false, "payments.create":true } },
    funds, assignments:[{ user_id:"staff-1", fund_id:"f-central", is_active:true, actions:["applications.create","payments.create"] }],
  });
  assert.equal(canAccessFundAction(result, "f-local-a", "applications.create"), false);
  assert.equal(canAccessFundAction(result, "f-central", "applications.create"), false);
  assert.equal(canAccessFundAction(result, "f-central", "payments.create"), false);
});

test("legacy approval override maps to the existing application decision permission", () => {
  const executive = { ...profile, app_role:"executive", permission_overrides:{ "approvals.decide":false } };
  const result = resolveFundAccess({ profile:executive, funds, assignments:[] });
  assert.equal(canAccessFundAction(result, "f-local-a", "applications.decide"), false);
});

test("role defaults mirror registrar, treasurer, collector, executive and auditor", () => {
  const check = (role, action, expected) => {
    const result = resolveFundAccess({ profile:{ ...profile, app_role:role }, funds, assignments:[] });
    assert.equal(canAccessFundAction(result, "f-local-a", action), expected, role + ":" + action);
  };
  check("treasurer","payments.create",true);
  check("treasurer","expenses.create",true);
  check("treasurer","applications.create",false);
  check("collector","payments.create",true);
  check("collector","payments.update",false);
  check("executive","applications.decide",true);
  check("executive","audit.read",true);
  check("auditor","audit.read",true);
  check("auditor","applications.decide",false);
});

test("admin sees active eligible funds while supplementary and inactive funds remain excluded", () => {
  const result = resolveFundAccess({ profile:{ ...profile, app_role:"admin", tambon_id:null }, funds, assignments:[] });
  assert.deepEqual(result.funds.map((f) => f.fundId), ["f-central","f-lad","f-local-a","f-local-b"]);
});

test("unknown roles, malformed overrides, inactive profiles and invalid actions fail closed", () => {
  assert.equal(resolveFundAccess({ profile:{ ...profile, is_active:false }, funds, assignments:[] }).ok, false);
  assert.equal(resolveFundAccess({ profile:{ ...profile, app_role:"unknown" }, funds, assignments:[] }).ok, false);
  assert.equal(resolveFundAccess({ profile:{ ...profile, permission_overrides:{ "applications.create":"yes" } }, funds, assignments:[] }).ok, false);
  assert.equal(resolveFundAccess({ profile:{ ...profile, permission_overrides:{ "made.up":true } }, funds, assignments:[] }).ok, false);
  const result = resolveFundAccess({ profile, funds, assignments:[] });
  assert.equal(canAccessFundAction(result, "f-local-a", "made.up"), false);
});

test("assignments belonging to another account do not grant access", () => {
  const result = resolveFundAccess({ profile, funds, assignments:[{ user_id:"other", fund_id:"f-central", is_active:true, actions:["applications.create"] }] });
  assert.equal(canAccessFundAction(result, "f-central", "applications.create"), false);
});

test("duplicate active assignment rows deny the ambiguous fund", () => {
  const assignments = [
    { user_id:"staff-1", fund_id:"f-central", is_active:true, actions:["applications.create"] },
    { user_id:"staff-1", fund_id:"f-central", is_active:true, actions:["applications.read"] },
  ];
  const result = resolveFundAccess({ profile, funds, assignments });
  assert.equal(canAccessFundAction(result, "f-central", "applications.create"), false);
});

test("a malformed local-fund restriction fails closed for that fund", () => {
  const result = resolveFundAccess({
    profile, funds,
    assignments:[{ user_id:"staff-1", fund_id:"f-local-a", is_active:true, denied_actions:["not.a.real.action"] }],
  });
  assert.equal(canAccessFundAction(result, "f-local-a", "applications.create"), false);
});

test("local account assignment can narrow the tambon default without expanding role permissions", () => {
  const result = resolveFundAccess({
    profile,
    funds,
    assignments:[{ user_id:"staff-1", fund_id:"f-local-a", is_active:true, actions:["members.read","payments.create"] }],
  });
  assert.equal(canAccessFundAction(result, "f-local-a", "members.read"), true);
  assert.equal(canAccessFundAction(result, "f-local-a", "applications.create"), false);
  assert.equal(canAccessFundAction(result, "f-local-a", "payments.create"), false);
});
