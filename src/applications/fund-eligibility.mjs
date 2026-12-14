export function isSupplementaryFund(fund) {
  if (!fund || typeof fund !== "object") return false;
  const name = String(fund.name || "").normalize("NFC").trim();
  const code = String(fund.fund_code || fund.code || fund.legacy_id || "").trim().toUpperCase();
  return name.includes("กองทุนเสริม") || code === "BAN_LAO" || code === "NONG_BUA";
}
