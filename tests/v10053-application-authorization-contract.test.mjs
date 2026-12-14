import test from "node:test";
import assert from "node:assert/strict";
import { resolveApplicationCallerContext } from "../src/applications/authorization-contract.mjs";

const T1 = "tambon-01";
const T2 = "tambon-02";
const activeTambons = [T1, T2];
const catalog = [
  { id: "F1", is_active: true },
  { id: "F2", is_active: true },
  { id: "F3", is_active: false },
];
const registrar = {
  is_active: true,
  app_role: "registrar",
  tambon_id: T1,
  permission_overrides: {},
};

function resolve(overrides = {}) {
  return resolveApplicationCallerContext({
    profile: registrar,
    targetTambonId: T1,
    activeTambonIds: activeTambons,
    fundCatalog: catalog,
    configuredAuthorizedFundIds: ["F1", "F2"],
    ...overrides,
  });
}

test("allows registrar only within assigned tambon and explicit configured funds", () => {
  const result = resolve();
  assert.equal(result.ok, true);
  assert.deepEqual(result.value, {
    tambonId: T1,
    authorizedFundIds: ["F1", "F2"],
  });
});

test("allows admin to target another active tambon but still requires explicit fund policy", () => {
  const result = resolve({
    profile: {
      is_active: true,
      app_role: "admin",
      tambon_id: null,
      permission_overrides: {},
    },
    targetTambonId: T2,
  });
  assert.equal(result.ok, true);
  assert.equal(result.value.tambonId, T2);
});

test("honors permission overrides before role defaults, including admin denial", () => {
  assert.equal(resolve({
    profile: { ...registrar, permission_overrides: { "applications.create": false } },
  }).error.code, "APPLICATION_CREATE_FORBIDDEN");
  assert.equal(resolve({
    profile: { ...registrar, app_role: "treasurer", permission_overrides: { "applications.create": true } },
  }).ok, true);
  assert.equal(resolve({
    profile: { ...registrar, app_role: "admin", permission_overrides: { "applications.create": "false" } },
  }).error.code, "APPLICATION_CREATE_FORBIDDEN");
  assert.equal(resolve({
    profile: { ...registrar, permission_overrides: { "applications.create": "maybe" } },
  }).error.code, "APPLICATION_CREATE_FORBIDDEN");
});

test("rejects inactive profiles, roles without default permission, and inactive tambons", () => {
  assert.equal(resolve({ profile: { ...registrar, is_active: false } }).error.code, "INACTIVE_OR_INVALID_PROFILE");
  assert.equal(resolve({ profile: { ...registrar, app_role: "treasurer" } }).error.code, "APPLICATION_CREATE_FORBIDDEN");
  assert.equal(resolve({ targetTambonId: "inactive-tambon" }).error.code, "INVALID_TARGET_TAMBON");
});

test("rejects cross-tambon submission by non-admin callers", () => {
  assert.equal(resolve({ targetTambonId: T2 }).error.code, "TAMBON_FORBIDDEN");
});

test("fails closed when explicit fund authorization is missing or stale", () => {
  assert.equal(resolve({ configuredAuthorizedFundIds: [] }).error.code, "FUND_POLICY_NOT_CONFIGURED");
  assert.equal(resolve({ configuredAuthorizedFundIds: ["UNKNOWN"] }).error.code, "STALE_FUND_POLICY");
  assert.equal(resolve({ configuredAuthorizedFundIds: ["F3"] }).error.code, "STALE_FUND_POLICY");
  assert.equal(resolve({ configuredAuthorizedFundIds: ["F1", "F1"] }).error.code, "INVALID_FUND_POLICY");
});

test("rejects malformed or ambiguous server-side fund catalogs", () => {
  assert.equal(resolve({ fundCatalog: [{ id: "F1", is_active: true }, { id: "F1", is_active: true }] }).error.code, "INVALID_FUND_CATALOG");
  assert.equal(resolve({ fundCatalog: [{ id: "F1" }] }).error.code, "INVALID_FUND_CATALOG");
});

test("does not mutate trusted input objects", () => {
  const profile = { ...registrar, permission_overrides: {} };
  const funds = catalog.map((fund) => ({ ...fund }));
  const allowlist = ["F1", "F2"];
  const before = JSON.stringify({ profile, funds, allowlist });
  assert.equal(resolve({ profile, fundCatalog: funds, configuredAuthorizedFundIds: allowlist }).ok, true);
  assert.equal(JSON.stringify({ profile, funds, allowlist }), before);
});
