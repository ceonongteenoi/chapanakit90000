const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATUSES = new Set(["draft", "submitted", "under_review", "approved", "rejected", "cancelled"]);
const ROOT_KEYS = new Set(["applications", "totalCount", "limit", "offset"]);
const ROW_KEYS = new Set(["id", "applicationNo", "status", "tambonId", "submittedAt", "createdAt", "updatedAt", "applicantName", "funds"]);

export class ApplicationListApiError extends Error {
  constructor(code, status = 0) {
    super(code);
    this.name = "ApplicationListApiError";
    this.code = code;
    this.status = status;
  }
}

function validTimestamp(value) {
  return value === null || (typeof value === "string" && value.length <= 40 && Number.isFinite(Date.parse(value)));
}

function validateResponse(value) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).some(key => !ROOT_KEYS.has(key)) ||
      !Array.isArray(value.applications) || value.applications.length > 100 ||
      !Number.isInteger(value.totalCount) || value.totalCount < 0 ||
      !Number.isInteger(value.limit) || value.limit < 1 || value.limit > 100 ||
      !Number.isInteger(value.offset) || value.offset < 0 || value.offset > 5000 ||
      value.applications.length > value.limit) {
    throw new ApplicationListApiError("INVALID_RESPONSE");
  }

  const applications = value.applications.map(row => {
    if (!row || typeof row !== "object" || Array.isArray(row) ||
        Object.keys(row).some(key => !ROW_KEYS.has(key)) ||
        !UUID_RE.test(row.id || "") ||
        !(row.applicationNo === null || (typeof row.applicationNo === "string" && row.applicationNo.length <= 80)) ||
        !STATUSES.has(row.status) ||
        !(row.tambonId === null || UUID_RE.test(row.tambonId || "")) ||
        !validTimestamp(row.submittedAt) || !validTimestamp(row.createdAt) || !validTimestamp(row.updatedAt) ||
        typeof row.applicantName !== "string" || row.applicantName.length > 160 ||
        !Array.isArray(row.funds) || row.funds.length > 10) {
      throw new ApplicationListApiError("INVALID_RESPONSE");
    }
    const funds = row.funds.map(fund => {
      if (!fund || typeof fund !== "object" || Array.isArray(fund) ||
          Object.keys(fund).some(key => !["id", "name"].includes(key)) ||
          !UUID_RE.test(fund.id || "") ||
          typeof fund.name !== "string" || fund.name.length > 120) {
        throw new ApplicationListApiError("INVALID_RESPONSE");
      }
      return { id: fund.id, name: fund.name };
    });
    return {
      id: row.id,
      applicationNo: row.applicationNo,
      status: row.status,
      tambonId: row.tambonId,
      submittedAt: row.submittedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      applicantName: row.applicantName,
      funds,
    };
  });
  return { applications, totalCount: value.totalCount, limit: value.limit, offset: value.offset };
}

function normalizeConfigUrl(value) {
  try {
    const url = new URL(value);
    const localHttp = url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if ((url.protocol !== "https:" && !localHttp) || url.username || url.password ||
        url.pathname !== "/" || url.search || url.hash) return null;
    return url.origin;
  } catch {
    return null;
  }
}

function isPublicSupabaseKey(value) {
  const key = String(value || "").trim();
  if (!key || key.startsWith("sb_secret_") || key.toLowerCase().includes("service_role")) return false;
  // Legacy anon keys are JWTs with role=anon. Explicitly reject a service_role JWT.
  const parts = key.split(".");
  if (parts.length === 3) {
    try {
      const normalized = parts[1].replace(/-/g, "+").replace(/_/g, "/");
      const payload = JSON.parse(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=")));
      if (payload?.role && payload.role !== "anon") return false;
    } catch {
      return false;
    }
  }
  // Supabase publishable keys are non-secret public identifiers.
  return key.startsWith("sb_publishable_") || parts.length === 3;
}

async function readJsonWithinLimit(response, maxBytes = 131072) {
  const declared = Number(response.headers?.get?.("Content-Length") || 0);
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new ApplicationListApiError("INVALID_RESPONSE");
  }
  if (!response.body?.getReader) {
    let text;
    try { text = await response.text(); } catch { throw new ApplicationListApiError("INVALID_RESPONSE"); }
    if (new TextEncoder().encode(text).byteLength > maxBytes) throw new ApplicationListApiError("INVALID_RESPONSE");
    try { return JSON.parse(text); } catch { throw new ApplicationListApiError("INVALID_RESPONSE"); }
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    let part;
    try { part = await reader.read(); } catch { throw new ApplicationListApiError("INVALID_RESPONSE"); }
    if (part.done) break;
    total += part.value.byteLength;
    if (total > maxBytes) {
      try { await reader.cancel(); } catch { /* stream already closed */ }
      throw new ApplicationListApiError("INVALID_RESPONSE");
    }
    chunks.push(part.value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  let text;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { throw new ApplicationListApiError("INVALID_RESPONSE"); }
  try { return JSON.parse(text); }
  catch { throw new ApplicationListApiError("INVALID_RESPONSE"); }
}

/**
 * Browser-side caller-JWT client for the V103.97 application-list Edge handler.
 * This module is intentionally not wired into the Production loader yet.
 * The caller must supply the current access token from the authenticated session;
 * this helper never reads localStorage/sessionStorage or persists credentials.
 */
export function createApplicationListApi({ supabaseUrl, publicKey, getAccessToken, fetchImpl = globalThis.fetch }) {
  const baseUrl = normalizeConfigUrl(supabaseUrl);
  if (!baseUrl || !isPublicSupabaseKey(publicKey) ||
      typeof getAccessToken !== "function" || typeof fetchImpl !== "function") {
    throw new ApplicationListApiError("CLIENT_NOT_CONFIGURED");
  }

  return {
    async list({ requestId, tambonFilter = null, statusFilter = null, limit = 50, offset = 0 } = {}) {
      if (!UUID_RE.test(requestId || "") ||
          !(tambonFilter === null || UUID_RE.test(tambonFilter || "")) ||
          !(statusFilter === null || STATUSES.has(statusFilter)) ||
          !Number.isInteger(limit) || limit < 1 || limit > 100 ||
          !Number.isInteger(offset) || offset < 0 || offset > 5000) {
        throw new ApplicationListApiError("INVALID_REQUEST");
      }

      const token = await getAccessToken();
      if (typeof token !== "string" || !token.trim() || /\s/.test(token.trim())) {
        throw new ApplicationListApiError("AUTHENTICATION_REQUIRED", 401);
      }

      let response;
      try {
        response = await fetchImpl(baseUrl + "/functions/v1/application-list", {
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
          body: JSON.stringify({
            request_id: requestId,
            tambon_filter: tambonFilter,
            status_filter: statusFilter,
            limit,
            offset,
          }),
        });
      } catch {
        throw new ApplicationListApiError("NETWORK_ERROR");
      }

      if (!response || !Number.isInteger(response.status)) {
        throw new ApplicationListApiError("INVALID_RESPONSE");
      }
      if (!response.ok) {
        // Never surface Edge, PostgREST, or database response bodies to the UI.
        throw new ApplicationListApiError(response.status === 401 ? "AUTHENTICATION_REQUIRED" :
          response.status === 403 ? "ACCESS_DENIED" :
          response.status === 503 ? "SERVICE_UNAVAILABLE" : "REQUEST_FAILED", response.status);
      }
      const contentType = response.headers?.get?.("Content-Type") || "";
      if (!/^application\/json(?:\s*;|\s*$)/i.test(contentType)) {
        throw new ApplicationListApiError("INVALID_RESPONSE");
      }
      const payload = await readJsonWithinLimit(response);
      return validateResponse(payload);
    },
  };
}
