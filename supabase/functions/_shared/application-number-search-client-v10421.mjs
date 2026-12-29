const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ROOT_KEYS = new Set(["items", "limit"]);
const ITEM_KEYS = new Set(["id", "applicationNo", "status", "tambonId", "submittedAt", "createdAt"]);
const STATUSES = new Set(["draft", "submitted", "under_review", "approved", "rejected", "cancelled"]);

export class ApplicationNumberSearchApiError extends Error {
  constructor(code, status = 0) {
    super(code);
    this.name = "ApplicationNumberSearchApiError";
    this.code = code;
    this.status = status;
  }
}

function validQuery(value) {
  return typeof value === "string" && value === value.trim() &&
    value.length >= 3 && value.length <= 40 && !/[%_\\\s]/.test(value);
}

function validTimestamp(value) {
  return value === null || (typeof value === "string" && value.length <= 40 && Number.isFinite(Date.parse(value)));
}

function normalizeConfigUrl(value) {
  try {
    const url = new URL(value);
    const localHttp = url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if ((url.protocol !== "https:" && !localHttp) || url.username || url.password ||
        url.pathname !== "/" || url.search || url.hash) return null;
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

function validateResponse(value, expectedLimit) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).some(key => !ROOT_KEYS.has(key)) ||
      !Array.isArray(value.items) || value.items.length > 20 ||
      !Number.isInteger(value.limit) || value.limit < 1 || value.limit > 20 ||
      value.limit !== expectedLimit || value.items.length > value.limit) {
    throw new ApplicationNumberSearchApiError("INVALID_RESPONSE");
  }
  const seen = new Set();
  const items = value.items.map(row => {
    if (!row || typeof row !== "object" || Array.isArray(row) ||
        Object.keys(row).some(key => !ITEM_KEYS.has(key)) ||
        !UUID_RE.test(row.id || "") ||
        typeof row.applicationNo !== "string" || !row.applicationNo.trim() || row.applicationNo.length > 80 ||
        !STATUSES.has(row.status) ||
        !(row.tambonId === null || UUID_RE.test(row.tambonId || "")) ||
        !validTimestamp(row.submittedAt) || !validTimestamp(row.createdAt) ||
        seen.has(row.id)) {
      throw new ApplicationNumberSearchApiError("INVALID_RESPONSE");
    }
    seen.add(row.id);
    return {
      id: row.id,
      applicationNo: row.applicationNo,
      status: row.status,
      tambonId: row.tambonId,
      submittedAt: row.submittedAt,
      createdAt: row.createdAt,
    };
  });
  return Object.freeze({ items: Object.freeze(items.map(Object.freeze)), limit: value.limit });
}

async function readJsonWithinLimit(response, maxBytes = 65536) {
  const declared = Number(response.headers?.get?.("Content-Length") || 0);
  if (Number.isFinite(declared) && declared > maxBytes) throw new ApplicationNumberSearchApiError("INVALID_RESPONSE");
  if (!response.body?.getReader) {
    let raw;
    try { raw = await response.text(); } catch { throw new ApplicationNumberSearchApiError("INVALID_RESPONSE"); }
    if (new TextEncoder().encode(raw).byteLength > maxBytes) throw new ApplicationNumberSearchApiError("INVALID_RESPONSE");
    try { return JSON.parse(raw); } catch { throw new ApplicationNumberSearchApiError("INVALID_RESPONSE"); }
  }
  const reader = response.body.getReader(), chunks = [];
  let total = 0;
  while (true) {
    let part;
    try { part = await reader.read(); } catch { throw new ApplicationNumberSearchApiError("INVALID_RESPONSE"); }
    if (part.done) break;
    total += part.value.byteLength;
    if (total > maxBytes) {
      try { await reader.cancel(); } catch { /* stream already closed */ }
      throw new ApplicationNumberSearchApiError("INVALID_RESPONSE");
    }
    chunks.push(part.value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  let raw;
  try { raw = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { throw new ApplicationNumberSearchApiError("INVALID_RESPONSE"); }
  try { return JSON.parse(raw); } catch { throw new ApplicationNumberSearchApiError("INVALID_RESPONSE"); }
}

/** Caller-JWT browser client for V104.20. Never accesses browser storage or caches search results. */
export function createApplicationNumberSearchApi({
  supabaseUrl, publicKey, getAccessToken, fetchImpl = globalThis.fetch,
} = {}) {
  const baseUrl = normalizeConfigUrl(supabaseUrl);
  if (!baseUrl || !isPublicSupabaseKey(publicKey) ||
      typeof getAccessToken !== "function" || typeof fetchImpl !== "function") {
    throw new ApplicationNumberSearchApiError("CLIENT_NOT_CONFIGURED");
  }

  return {
    async search({ requestId, query, limit = 10 } = {}) {
      if (!UUID_RE.test(requestId || "") || !validQuery(query) ||
          !Number.isInteger(limit) || limit < 1 || limit > 20) {
        throw new ApplicationNumberSearchApiError("INVALID_REQUEST");
      }

      let token;
      try { token = await getAccessToken(); }
      catch { throw new ApplicationNumberSearchApiError("AUTHENTICATION_REQUIRED", 401); }
      if (typeof token !== "string" || !token.trim() || /\s/.test(token.trim())) {
        throw new ApplicationNumberSearchApiError("AUTHENTICATION_REQUIRED", 401);
      }

      let response;
      try {
        response = await fetchImpl(baseUrl + "/functions/v1/application-number-search-v10420", {
          method: "POST",
          mode: "cors",
          credentials: "omit",
          cache: "no-store",
          redirect: "error",
          headers: {
            Authorization: "Bearer " + token.trim(),
            apikey: publicKey.trim(),
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ request_id: requestId, query, limit }),
        });
      } catch { throw new ApplicationNumberSearchApiError("NETWORK_ERROR"); }

      if (!response || !Number.isInteger(response.status)) throw new ApplicationNumberSearchApiError("INVALID_RESPONSE");
      if (!response.ok) {
        throw new ApplicationNumberSearchApiError(
          response.status === 401 ? "AUTHENTICATION_REQUIRED" :
          response.status === 403 ? "ACCESS_DENIED" :
          response.status === 503 ? "SERVICE_UNAVAILABLE" : "REQUEST_FAILED",
          response.status,
        );
      }
      const contentType = response.headers?.get?.("Content-Type") || "";
      if (!/^application\/json(?:\s*;|\s*$)/i.test(contentType)) {
        throw new ApplicationNumberSearchApiError("INVALID_RESPONSE");
      }
      return validateResponse(await readJsonWithinLimit(response), limit);
    },
  };
}
