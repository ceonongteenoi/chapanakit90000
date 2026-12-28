const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATUSES = new Set(["draft", "submitted", "under_review", "approved", "rejected", "cancelled"]);
const ROOT_KEYS = new Set(["application"]);
const APP_KEYS = new Set(["id", "applicationNo", "status", "tambonId", "tambonName", "submittedAt", "createdAt", "updatedAt", "applicant", "funds", "beneficiaries"]);
const APPLICANT_KEYS = new Set(["prefix", "firstName", "lastName", "idLast4", "dateOfBirth", "phone", "address", "moo", "tambon", "consent"]);

export class ApplicationReviewApiError extends Error {
  constructor(code, status = 0) {
    super(code);
    this.name = "ApplicationReviewApiError";
    this.code = code;
    this.status = status;
  }
}

function boundedString(value, max) {
  return typeof value === "string" && value.length <= max;
}

function validTimestamp(value) {
  return value === null || (typeof value === "string" && value.length <= 40 && Number.isFinite(Date.parse(value)));
}

function normalizeReview(value) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).some(key => !ROOT_KEYS.has(key))) {
    throw new ApplicationReviewApiError("INVALID_RESPONSE");
  }
  const a = value.application;
  if (!a || typeof a !== "object" || Array.isArray(a) ||
      Object.keys(a).some(key => !APP_KEYS.has(key)) ||
      !UUID_RE.test(a.id || "") || !boundedString(a.applicationNo, 80) ||
      !STATUSES.has(a.status) || !UUID_RE.test(a.tambonId || "") ||
      !boundedString(a.tambonName, 120) ||
      !validTimestamp(a.submittedAt) || !validTimestamp(a.createdAt) || !validTimestamp(a.updatedAt) ||
      !Array.isArray(a.funds) || a.funds.length > 10 ||
      !Array.isArray(a.beneficiaries) || a.beneficiaries.length > 10) {
    throw new ApplicationReviewApiError("INVALID_RESPONSE");
  }

  const p = a.applicant;
  if (!p || typeof p !== "object" || Array.isArray(p) ||
      Object.keys(p).some(key => !APPLICANT_KEYS.has(key)) ||
      !boundedString(p.prefix, 40) || !boundedString(p.firstName, 100) ||
      !boundedString(p.lastName, 100) ||
      !(p.idLast4 === null || (typeof p.idLast4 === "string" && /^\d{4}$/.test(p.idLast4))) ||
      !boundedString(p.dateOfBirth, 10) || !/^(?:\d{4}-\d{2}-\d{2})?$/.test(p.dateOfBirth) ||
      !boundedString(p.phone, 32) || !boundedString(p.address, 300) ||
      !boundedString(p.moo, 40) || !boundedString(p.tambon, 120) ||
      typeof p.consent !== "boolean") {
    throw new ApplicationReviewApiError("INVALID_RESPONSE");
  }

  const funds = a.funds.map(f => {
    if (!f || typeof f !== "object" || Array.isArray(f) ||
        Object.keys(f).some(key => !["id", "name"].includes(key)) ||
        !UUID_RE.test(f.id || "") || !boundedString(f.name, 120)) {
      throw new ApplicationReviewApiError("INVALID_RESPONSE");
    }
    return { id: f.id, name: f.name };
  });
  const beneficiaries = a.beneficiaries.map(b => {
    if (!b || typeof b !== "object" || Array.isArray(b) ||
        Object.keys(b).some(key => !["position", "name", "relationship", "age"].includes(key)) ||
        !Number.isInteger(b.position) || b.position < 1 || b.position > 10 ||
        !boundedString(b.name, 160) || !boundedString(b.relationship, 80) ||
        !boundedString(b.age, 4)) {
      throw new ApplicationReviewApiError("INVALID_RESPONSE");
    }
    return { position: b.position, name: b.name, relationship: b.relationship, age: b.age };
  });

  return {
    application: {
      id: a.id, applicationNo: a.applicationNo, status: a.status,
      tambonId: a.tambonId, tambonName: a.tambonName,
      submittedAt: a.submittedAt, createdAt: a.createdAt, updatedAt: a.updatedAt,
      applicant: {
        prefix: p.prefix, firstName: p.firstName, lastName: p.lastName,
        idLast4: p.idLast4, dateOfBirth: p.dateOfBirth, phone: p.phone,
        address: p.address, moo: p.moo, tambon: p.tambon, consent: p.consent,
      },
      funds, beneficiaries,
    },
  };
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

async function readJsonWithinLimit(response, maxBytes = 131072) {
  const declared = Number(response.headers?.get?.("Content-Length") || 0);
  if (Number.isFinite(declared) && declared > maxBytes) throw new ApplicationReviewApiError("INVALID_RESPONSE");
  if (!response.body?.getReader) {
    let text;
    try { text = await response.text(); } catch { throw new ApplicationReviewApiError("INVALID_RESPONSE"); }
    if (new TextEncoder().encode(text).byteLength > maxBytes) throw new ApplicationReviewApiError("INVALID_RESPONSE");
    try { return JSON.parse(text); } catch { throw new ApplicationReviewApiError("INVALID_RESPONSE"); }
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    let part;
    try { part = await reader.read(); } catch { throw new ApplicationReviewApiError("INVALID_RESPONSE"); }
    if (part.done) break;
    total += part.value.byteLength;
    if (total > maxBytes) {
      try { await reader.cancel(); } catch { /* stream already closed */ }
      throw new ApplicationReviewApiError("INVALID_RESPONSE");
    }
    chunks.push(part.value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  let text;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { throw new ApplicationReviewApiError("INVALID_RESPONSE"); }
  try { return JSON.parse(text); } catch { throw new ApplicationReviewApiError("INVALID_RESPONSE"); }
}

/**
 * Browser-side caller-JWT client for the V104.01 audited application review Edge Function.
 * The caller injects a current access-token provider; credentials are never persisted here.
 * This helper is not wired into the Production detail drawer yet.
 */
export function createApplicationReviewApi({ supabaseUrl, publicKey, getAccessToken, fetchImpl = globalThis.fetch }) {
  const baseUrl = normalizeConfigUrl(supabaseUrl);
  if (!baseUrl || !isPublicSupabaseKey(publicKey) ||
      typeof getAccessToken !== "function" || typeof fetchImpl !== "function") {
    throw new ApplicationReviewApiError("CLIENT_NOT_CONFIGURED");
  }

  return {
    async review({ applicationId, requestId } = {}) {
      if (!UUID_RE.test(applicationId || "") || !UUID_RE.test(requestId || "")) {
        throw new ApplicationReviewApiError("INVALID_REQUEST");
      }
      const token = await getAccessToken();
      if (typeof token !== "string" || !token.trim() || /\s/.test(token.trim())) {
        throw new ApplicationReviewApiError("AUTHENTICATION_REQUIRED", 401);
      }

      let response;
      try {
        response = await fetchImpl(baseUrl + "/functions/v1/application-review-v10401", {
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
          body: JSON.stringify({ application_id: applicationId, request_id: requestId }),
        });
      } catch {
        throw new ApplicationReviewApiError("NETWORK_ERROR");
      }

      if (!response || !Number.isInteger(response.status)) throw new ApplicationReviewApiError("INVALID_RESPONSE");
      if (!response.ok) {
        throw new ApplicationReviewApiError(response.status === 401 ? "AUTHENTICATION_REQUIRED" :
          response.status === 403 ? "ACCESS_DENIED" :
          response.status === 503 ? "SERVICE_UNAVAILABLE" : "REQUEST_FAILED", response.status);
      }
      const contentType = response.headers?.get?.("Content-Type") || "";
      if (!/^application\/json(?:\s*;|\s*$)/i.test(contentType)) throw new ApplicationReviewApiError("INVALID_RESPONSE");
      return normalizeReview(await readJsonWithinLimit(response));
    },
  };
}
