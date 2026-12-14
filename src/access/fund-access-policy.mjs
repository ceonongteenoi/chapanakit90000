import { isSupplementaryFund } from "../applications/fund-eligibility.mjs";

export const FUND_ACTIONS = Object.freeze([
  "members.read", "members.create", "members.update",
  "applications.read", "applications.create", "applications.update", "applications.decide",
  "payments.read", "payments.create", "payments.update",
  "claims.read", "claims.create", "claims.verify", "claims.decide", "claims.pay",
  "expenses.read", "expenses.create", "reports.read", "audit.read", "documents.read",
]);

// These defaults intentionally mirror the existing ROLES/PERMS contract in index.html.
const ROLE_DEFAULTS = Object.freeze({
  admin: FUND_ACTIONS,
  executive: ["members.read","applications.read","payments.read","claims.read","applications.decide","claims.decide","audit.read","reports.read"],
  treasurer: ["members.read","payments.read","payments.create","payments.update","expenses.read","expenses.create","claims.read","claims.pay","reports.read","documents.read"],
  registrar: ["members.read","members.create","members.update","applications.read","applications.create","reports.read","documents.read"],
  collector: ["members.read","payments.read","payments.create","reports.read"],
  auditor: ["members.read","applications.read","payments.read","claims.read","audit.read","reports.read","documents.read"],
  member: [],
});

// v67_profiles.permission_overrides uses these established keys, not FUND_ACTIONS names.
const LEGACY_OVERRIDE_MAP = Object.freeze({
  "members.read": ["members.read"],
  "members.create": ["members.create"],
  "members.update": ["members.update"],
  "applications.read": ["applications.read"],
  "applications.create": ["applications.create"],
  "applications.update": ["applications.update"],
  "payments.read": ["payments.read","expenses.read"],
  "payments.create": ["payments.create"],
  "payments.update": ["payments.update"],
  "claims.read": ["claims.read"],
  "claims.create": ["claims.create"],
  "claims.verify": ["claims.verify"],
  "claims.approve": ["claims.decide"],
  "claims.pay": ["claims.pay"],
  "expenses.create": ["expenses.create"],
  "reports.read": ["reports.read"],
  "audit.read": ["audit.read"],
  "approvals.decide": ["applications.decide"],
  "documents.read": ["documents.read"],
  "documents.create": ["applications.create"],
  "member_portal.read": [],
});

const CENTRAL_AND_LAD_BUA_KHAO = new Set(["CENTRAL","LAD_BUA_KHAO"]);
const deny = (error) => ({ ok:false, error, funds:[] });
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

function effectiveActions(profile) {
  const defaults = ROLE_DEFAULTS[profile.app_role];
  if (!defaults) return null;
  const result = new Set(defaults);
  const overrides = profile.permission_overrides;
  if (overrides !== undefined && !isObject(overrides)) return null;

  for (const [key, value] of Object.entries(overrides || {})) {
    const mapped = LEGACY_OVERRIDE_MAP[key];
    if (!mapped || typeof value !== "boolean") return null;
    for (const action of mapped) {
      if (value) result.add(action);
      else result.delete(action);
    }
  }
  return result;
}

function validActionList(actions) {
  return Array.isArray(actions) &&
    actions.every((action) => typeof action === "string" && FUND_ACTIONS.includes(action));
}

/**
 * Resolve only from trusted server-side profile, fund catalog, and assignment rows.
 * Do not pass browser-supplied authorization context into this function.
 */
export function resolveFundAccess({ profile, funds, assignments }) {
  if (!isObject(profile) || profile.is_active !== true ||
      typeof profile.user_id !== "string" || !profile.user_id ||
      !Array.isArray(funds) || !Array.isArray(assignments)) {
    return deny("INVALID_TRUSTED_CONTEXT");
  }

  const roleActions = effectiveActions(profile);
  if (!roleActions) return deny("UNKNOWN_ROLE_OR_INVALID_PERMISSION_OVERRIDE");

  const eligibleFunds = funds.filter((fund) =>
    isObject(fund) &&
    typeof fund.id === "string" &&
    typeof fund.fund_code === "string" &&
    fund.is_active === true &&
    !isSupplementaryFund(fund)
  );

  if (profile.app_role === "admin") {
    return {
      ok: true, error: null,
      funds: eligibleFunds.map((fund) => ({
        fundId: fund.id, fundCode: fund.fund_code,
        source: "system_admin", actions: FUND_ACTIONS.filter((a) => roleActions.has(a)),
      })),
    };
  }

  const resolved = [];
  for (const fund of eligibleFunds) {
    const grants = assignments.filter((assignment) =>
      isObject(assignment) &&
      assignment.is_active === true &&
      assignment.user_id === profile.user_id &&
      assignment.fund_id === fund.id
    );

    // Conflicting active rows are ambiguous: deny this fund instead of choosing one.
    if (grants.length > 1) continue;

    let allowed = new Set();
    let source = null;

    if (CENTRAL_AND_LAD_BUA_KHAO.has(fund.fund_code)) {
      const grant = grants[0];
      if (grant && validActionList(grant.actions)) {
        allowed = new Set(grant.actions.filter((action) => roleActions.has(action)));
        source = "explicit_account_assignment";
      }
    } else if (typeof fund.tambon_id === "string" &&
               typeof profile.tambon_id === "string" &&
               fund.tambon_id === profile.tambon_id) {
      allowed = new Set(roleActions);
      source = "tambon_default";
      const restriction = grants[0];
      if (restriction) {
        if (restriction.actions !== undefined) {
          if (!validActionList(restriction.actions)) continue;
          allowed = new Set([...allowed].filter((action) => restriction.actions.includes(action)));
        }
        if (restriction.denied_actions !== undefined) {
          if (!validActionList(restriction.denied_actions)) continue;
          for (const action of restriction.denied_actions) allowed.delete(action);
        }
      }
    }

    if (source && allowed.size) {
      resolved.push({
        fundId: fund.id, fundCode: fund.fund_code, source,
        actions: FUND_ACTIONS.filter((action) => allowed.has(action)),
      });
    }
  }

  return { ok:true, error:null, funds:resolved };
}

export function canAccessFundAction(context, fundId, action) {
  if (!isObject(context) || context.ok !== true ||
      typeof fundId !== "string" || !FUND_ACTIONS.includes(action) ||
      !Array.isArray(context.funds)) return false;
  const fund = context.funds.find((entry) => entry.fundId === fundId);
  return Boolean(fund && Array.isArray(fund.actions) && fund.actions.includes(action));
}
