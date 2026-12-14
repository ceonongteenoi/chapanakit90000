import { isSupplementaryFund } from "./fund-eligibility.mjs";

const DEFAULT_CREATE_ROLES = new Set(["admin", "registrar"]);

function fail(code, message) {
  return { ok: false, error: { code, message } };
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" &&
    !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}

function canCreateApplications(profile) {
  const overrides = profile.permission_overrides;
  if (!isPlainObject(overrides)) return false;

  if (Object.prototype.hasOwnProperty.call(overrides, "applications.create")) {
    const value = overrides["applications.create"];
    if (value === true || value === "true") return true;
    if (value === false || value === "false") return false;
    // Match private.v67_has_permission: a present but malformed override denies.
    return false;
  }

  return DEFAULT_CREATE_ROLES.has(profile.app_role);
}

/**
 * Resolve application caller context from trusted server-side records.
 * Every argument must come from authenticated server lookups or server config,
 * never from browser-supplied role, profile, fund, or permission fields.
 */
export function resolveApplicationCallerContext({
  profile,
  targetTambonId,
  activeTambonIds,
  fundCatalog,
  configuredAuthorizedFundIds,
}) {
  if (!isPlainObject(profile) || profile.is_active !== true ||
      typeof profile.app_role !== "string" || !profile.app_role) {
    return fail("INACTIVE_OR_INVALID_PROFILE", "An active server-side staff profile is required.");
  }

  if (!canCreateApplications(profile)) {
    return fail("APPLICATION_CREATE_FORBIDDEN", "The caller does not have applications.create permission.");
  }

  if (typeof targetTambonId !== "string" || !targetTambonId.trim() ||
      !Array.isArray(activeTambonIds) ||
      !activeTambonIds.includes(targetTambonId)) {
    return fail("INVALID_TARGET_TAMBON", "The target tambon must be an active server-verified tambon.");
  }

  if (profile.app_role !== "admin" && profile.tambon_id !== targetTambonId) {
    return fail("TAMBON_FORBIDDEN", "The caller may only create applications in their assigned tambon.");
  }

  if (!Array.isArray(fundCatalog) || !Array.isArray(configuredAuthorizedFundIds)) {
    return fail("FUND_POLICY_NOT_CONFIGURED", "A trusted fund catalog and explicit fund authorization policy are required.");
  }
  if (configuredAuthorizedFundIds.length === 0 ||
      configuredAuthorizedFundIds.some((id) => typeof id !== "string" || !id.trim())) {
    return fail("FUND_POLICY_NOT_CONFIGURED", "No explicit authorized fund IDs are configured for this caller.");
  }

  const activeFunds = new Set();
  for (const fund of fundCatalog) {
    if (!isPlainObject(fund) || typeof fund.id !== "string" ||
        !fund.id.trim() || typeof fund.is_active !== "boolean" ||
        activeFunds.has(fund.id)) {
      return fail("INVALID_FUND_CATALOG", "The server-side fund catalog is incomplete or ambiguous.");
    }
    if (fund.is_active && !isSupplementaryFund(fund)) activeFunds.add(fund.id);
  }

  const authorizedFundIds = [...configuredAuthorizedFundIds];
  if (new Set(authorizedFundIds).size !== authorizedFundIds.length) {
    return fail("INVALID_FUND_POLICY", "The configured fund policy contains duplicate IDs.");
  }
  if (authorizedFundIds.some((id) => !activeFunds.has(id))) {
    return fail("STALE_FUND_POLICY", "The configured fund policy references an unknown or inactive fund.");
  }

  return {
    ok: true,
    value: {
      tambonId: targetTambonId,
      authorizedFundIds,
    },
  };
}
