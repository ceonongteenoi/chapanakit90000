import { isSupplementaryFund } from "../applications/fund-eligibility.mjs";

export const FUND_ACTIONS = Object.freeze(["members.read","members.create","members.update","applications.read","applications.create","applications.decide","payments.read","payments.create","payments.update","reports.read","audit.read"]);
const ROLE_DEFAULTS = Object.freeze({
  admin: FUND_ACTIONS,
  executive: ["members.read","applications.read","applications.decide","payments.read","reports.read","audit.read"],
  registrar: ["members.read","members.create","members.update","applications.read","applications.create"],
  treasurer: ["members.read","payments.read","payments.create","payments.update","reports.read"],
  collector: ["members.read","payments.read","payments.create"],
  auditor: ["members.read","applications.read","payments.read","reports.read","audit.read"],
  member: [],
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
  for (const action of FUND_ACTIONS) {
    if (overrides && Object.prototype.hasOwnProperty.call(overrides, action)) {
      if (overrides[action] === true || overrides[action] === "true") result.add(action);
      else if (overrides[action] === false || overrides[action] === "false") result.delete(action);
      else return null;
    }
  }
  return result;
}

/** Resolve from trusted server-side profile, fund catalog, and assignment rows only. */
export function resolveFundAccess({ profile, funds, assignments }) {
  if (!isObject(profile) || profile.is_active !== true || typeof profile.user_id !== "string" || !profile.user_id || !Array.isArray(funds) || !Array.isArray(assignments)) return deny("INVALID_TRUSTED_CONTEXT");
  const actions = effectiveActions(profile);
  if (!actions) return deny("UNKNOWN_ROLE_OR_INVALID_PERMISSION_OVERRIDE");
  const eligibleFunds = funds.filter((f) => isObject(f) && typeof f.id === "string" && typeof f.fund_code === "string" && f.is_active === true && !isSupplementaryFund(f));
  if (profile.app_role === "admin") return { ok:true, error:null, funds:eligibleFunds.map((f) => ({ fundId:f.id, fundCode:f.fund_code, source:"system_admin", actions:[...actions] })) };
  const resolved = [];
  for (const fund of eligibleFunds) {
    const grants = assignments.filter((a) => isObject(a) && a.is_active === true && a.user_id === profile.user_id && a.fund_id === fund.id);
    let allowed = new Set();
    let source = null;
    if (CENTRAL_AND_LAD_BUA_KHAO.has(fund.fund_code)) {
      const grant = grants.find((a) => Array.isArray(a.actions));
      if (grant) { allowed = new Set(grant.actions.filter((action) => actions.has(action))); source = "explicit_account_assignment"; }
    } else if (typeof fund.tambon_id === "string" && typeof profile.tambon_id === "string" && fund.tambon_id === profile.tambon_id) {
      allowed = new Set(actions); source = "tambon_default";
      const restriction = grants.find((a) => Array.isArray(a.denied_actions));
      if (restriction) for (const action of restriction.denied_actions) allowed.delete(action);
    }
    if (source && allowed.size) resolved.push({ fundId:fund.id, fundCode:fund.fund_code, source, actions:FUND_ACTIONS.filter((a) => allowed.has(a)) });
  }
  return { ok:true, error:null, funds:resolved };
}

export function canAccessFundAction(context, fundId, action) {
  if (!isObject(context) || context.ok !== true || typeof fundId !== "string" || !FUND_ACTIONS.includes(action)) return false;
  const fund = context.funds.find((f) => f.fundId === fundId);
  return Boolean(fund && fund.actions.includes(action));
}