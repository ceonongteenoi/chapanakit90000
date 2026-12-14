(function (root) {
  "use strict";
  const SUPPLEMENTARY_FUND_CODES = new Set(["BAN_LAO", "NONG_BUA"]);
  function isSupplementaryFund(fund) {
    if (!fund || typeof fund !== "object") return false;
    const name = String(fund.name || "").normalize("NFC").trim();
    const code = String(fund.fund_code || fund.code || fund.legacy_id || "").trim().toUpperCase();
    return name.includes("กองทุนเสริม") || SUPPLEMENTARY_FUND_CODES.has(code);
  }
  function listApplicationFunds(funds) {
    if (!Array.isArray(funds)) return [];
    return funds.filter((fund) => fund && fund.active === true && !isSupplementaryFund(fund));
  }
  const api = Object.freeze({ isSupplementaryFund, listApplicationFunds });
  root.V100ApplicationFundEligibility = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(globalThis);
