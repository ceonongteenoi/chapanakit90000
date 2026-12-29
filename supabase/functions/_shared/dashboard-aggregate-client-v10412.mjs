const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ROOT_KEYS = new Set(["monthStart", "timezone", "totalCount", "monthlyCount", "submittedCount", "underReviewCount", "approvedCount", "rejectedCount", "cancelledCount", "draftCount", "unassignedCount", "byTambon"]);
const TAMBON_KEYS = new Set(["tambonId", "tambonName", "totalCount", "submittedCount", "underReviewCount", "approvedCount", "rejectedCount", "cancelledCount", "draftCount"]);
const COUNT_KEYS = ["totalCount", "monthlyCount", "submittedCount", "underReviewCount", "approvedCount", "rejectedCount", "cancelledCount", "draftCount", "unassignedCount"];

export class DashboardAggregateApiError extends Error {
  constructor(code, status = 0) {
    super(code);
    this.name = "DashboardAggregateApiError";
    this.code = code;
    this.status = status;
  }
}
function validCount(value) {
  return Number.isSafeInteger(value) && value >= 0 && value <= 1000000000;
}
function normalizeConfigUrl(value) {
  try {
    const url = new URL(value);
    const localHttp = url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if ((url.protocol !== "https:" && !localHttp) || url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null;
    return url.origin;
  } catch { return null; }
}
function isPublicSupabaseKey(value) {
  const key = String(value || "").trim();
  if (!key || key.startsWith("sb_secret_") || key.toLowerCase().includes("service_role")) return false;
  const parts = key.split(".");
  if (parts.length === 3) {
    try {
      const normalized = parts[1].replace(/-/g, "+").replace(/_/g, "/");
      const payload = JSON.parse(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=")));
      if (payload?.role && payload.role !== "anon") return false;
    } catch { return false; }
  }
  return key.startsWith("sb_publishable_") || parts.length === 3;
}
function validateResponse(value, expectedMonth, expectedTimezone) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).some(key => !ROOT_KEYS.has(key)) ||
      value.monthStart !== expectedMonth || value.timezone !== expectedTimezone ||
      COUNT_KEYS.some(key => !validCount(value[key])) ||
      !Array.isArray(value.byTambon) || value.byTambon.length > 100) throw new DashboardAggregateApiError("INVALID_RESPONSE");
  const seen = new Set();
  const byTambon = value.byTambon.map(item => {
    if (!item || typeof item !== "object" || Array.isArray(item) ||
        Object.keys(item).some(key => !TAMBON_KEYS.has(key)) ||
        !UUID_RE.test(item.tambonId || "") || seen.has(item.tambonId) ||
        typeof item.tambonName !== "string" || !item.tambonName.trim() || item.tambonName.length > 120 ||
        ["totalCount", "submittedCount", "underReviewCount", "approvedCount", "rejectedCount", "cancelledCount", "draftCount"].some(key => !validCount(item[key]))) throw new DashboardAggregateApiError("INVALID_RESPONSE");
    seen.add(item.tambonId);
    return {
      tambonId: item.tambonId, tambonName: item.tambonName,
      totalCount: item.totalCount, submittedCount: item.submittedCount,
      underReviewCount: item.underReviewCount, approvedCount: item.approvedCount,
      rejectedCount: item.rejectedCount, cancelledCount: item.cancelledCount,
      draftCount: item.draftCount,
    };
  });
  return {
    monthStart: value.monthStart, timezone: value.timezone,
    totalCount: value.totalCount, monthlyCount: value.monthlyCount,
    submittedCount: value.submittedCount, underReviewCount: value.underReviewCount,
    approvedCount: value.approvedCount, rejectedCount: value.rejectedCount,
    cancelledCount: value.cancelledCount, draftCount: value.draftCount,
    unassignedCount: value.unassignedCount, byTambon,
  };
}
async function readJsonWithinLimit(response, maxBytes = 65536) {
  const declared = Number(response.headers?.get?.("Content-Length") || 0);
  if (Number.isFinite(declared) && declared > maxBytes) throw new DashboardAggregateApiError("INVALID_RESPONSE");
  if (!response.body?.getReader) {
    let raw;
    try { raw = await response.text(); } catch { throw new DashboardAggregateApiError("INVALID_RESPONSE"); }
    if (new TextEncoder().encode(raw).byteLength > maxBytes) throw new DashboardAggregateApiError("INVALID_RESPONSE");
    try { return JSON.parse(raw); } catch { throw new DashboardAggregateApiError("INVALID_RESPONSE"); }
  }
  const reader = response.body.getReader(), chunks = [];
  let total = 0;
  while (true) {
    let part;
    try { part = await reader.read(); } catch { throw new DashboardAggregateApiError("INVALID_RESPONSE"); }
    if (part.done) break;
    total += part.value.byteLength;
    if (total > maxBytes) {
      try { await reader.cancel(); } catch { /* stream already closed */ }
      throw new DashboardAggregateApiError("INVALID_RESPONSE");
    }
    chunks.push(part.value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  let raw;
  try { raw = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { throw new DashboardAggregateApiError("INVALID_RESPONSE"); }
  try { return JSON.parse(raw); } catch { throw new DashboardAggregateApiError("INVALID_RESPONSE"); }
}

/** Browser client for V104.11. Current access token is injected per call; no browser storage is accessed. */
export function createDashboardAggregateApi({ supabaseUrl, publicKey, getAccessToken, fetchImpl = globalThis.fetch }) {
  const baseUrl = normalizeConfigUrl(supabaseUrl);
  if (!baseUrl || !isPublicSupabaseKey(publicKey) || typeof getAccessToken !== "function" || typeof fetchImpl !== "function") {
    throw new DashboardAggregateApiError("CLIENT_NOT_CONFIGURED");
  }
  return {
    async read({ requestId, month, timezone = "Asia/Bangkok", tambonFilter = null } = {}) {
      if (!UUID_RE.test(requestId || "") || typeof month !== "string" ||
          !/^\d{4}-(0[1-9]|1[0-2])-01$/.test(month) || month < "2000-01-01" || month > "2100-12-01" ||
          typeof timezone !== "string" || !timezone.trim() || timezone.length > 64 ||
          !(tambonFilter === null || UUID_RE.test(tambonFilter || ""))) throw new DashboardAggregateApiError("INVALID_REQUEST");
      let token;
      try { token = await getAccessToken(); } catch { throw new DashboardAggregateApiError("AUTHENTICATION_REQUIRED", 401); }
      if (typeof token !== "string" || !token.trim() || /\s/.test(token.trim())) throw new DashboardAggregateApiError("AUTHENTICATION_REQUIRED", 401);
      let response;
      try {
        response = await fetchImpl(baseUrl + "/functions/v1/dashboard-aggregate-v10411", {
          method: "POST", mode: "cors", credentials: "omit", cache: "no-store", redirect: "error",
          headers: { Authorization: "Bearer " + token.trim(), apikey: publicKey.trim(), "Content-Type": "application/json" },
          body: JSON.stringify({ request_id: requestId, month, timezone, tambon_filter: tambonFilter }),
        });
      } catch { throw new DashboardAggregateApiError("NETWORK_ERROR"); }
      if (!response || !Number.isInteger(response.status)) throw new DashboardAggregateApiError("INVALID_RESPONSE");
      if (!response.ok) throw new DashboardAggregateApiError(
        response.status === 401 ? "AUTHENTICATION_REQUIRED" : response.status === 403 ? "ACCESS_DENIED" :
        response.status === 503 ? "SERVICE_UNAVAILABLE" : "REQUEST_FAILED", response.status);
      const contentType = response.headers?.get?.("Content-Type") || "";
      if (!/^application\/json(?:\s*;|\s*$)/i.test(contentType)) throw new DashboardAggregateApiError("INVALID_RESPONSE");
      return validateResponse(await readJsonWithinLimit(response), month, timezone);
    },
  };
}
