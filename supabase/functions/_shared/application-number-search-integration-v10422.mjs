import { createApplicationNumberSearchApi } from "./application-number-search-client-v10421.mjs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ROOT_KEYS = new Set(["items", "limit"]);
const ITEM_KEYS = new Set(["id", "applicationNo", "status", "tambonId", "submittedAt", "createdAt"]);
const STATUSES = new Set(["draft", "submitted", "under_review", "approved", "rejected", "cancelled"]);

export class ApplicationNumberSearchIntegrationError extends Error {
  constructor(code) {
    super(code);
    this.name = "ApplicationNumberSearchIntegrationError";
    this.code = code;
  }
}

function defaultRequestId() {
  const value = globalThis.crypto?.randomUUID?.();
  if (!value) throw new ApplicationNumberSearchIntegrationError("REQUEST_ID_UNAVAILABLE");
  return value;
}

function validQuery(value) {
  return typeof value === "string" && value === value.trim() &&
    value.length >= 3 && value.length <= 40 && !/[%_\\\s]/.test(value);
}

function mapResult(result, expectedLimit) {
  if (!result || typeof result !== "object" || Array.isArray(result) ||
      Object.keys(result).some(key => !ROOT_KEYS.has(key)) ||
      result.limit !== expectedLimit || !Array.isArray(result.items) ||
      result.items.length > expectedLimit || result.items.length > 20) {
    throw new ApplicationNumberSearchIntegrationError("INVALID_SEARCH_RESPONSE");
  }
  const seen = new Set();
  const items = result.items.map(row => {
    if (!row || typeof row !== "object" || Array.isArray(row) ||
        Object.keys(row).some(key => !ITEM_KEYS.has(key)) ||
        !UUID_RE.test(row.id || "") ||
        typeof row.applicationNo !== "string" || !row.applicationNo.trim() || row.applicationNo.length > 80 ||
        !STATUSES.has(row.status) ||
        !(row.tambonId === null || UUID_RE.test(row.tambonId || "")) ||
        !(row.submittedAt === null || (typeof row.submittedAt === "string" && row.submittedAt.length <= 40 && Number.isFinite(Date.parse(row.submittedAt)))) ||
        !(row.createdAt === null || (typeof row.createdAt === "string" && row.createdAt.length <= 40 && Number.isFinite(Date.parse(row.createdAt)))) ||
        seen.has(row.id)) {
      throw new ApplicationNumberSearchIntegrationError("INVALID_SEARCH_RESPONSE");
    }
    seen.add(row.id);
    return Object.freeze({
      id: row.id,
      applicationNo: row.applicationNo,
      status: row.status,
      tambonId: row.tambonId,
      submittedAt: row.submittedAt,
      createdAt: row.createdAt,
    });
  });
  return Object.freeze({ items: Object.freeze(items), limit: result.limit });
}

/**
 * UI-facing integration adapter for audited application-number search.
 * Creates a fresh audit request UUID for every search and returns an immutable
 * allowlisted model. No cache, storage, applicant data, fallback or writes.
 */
export function createApplicationNumberSearchIntegration({ searchApi, requestIdFactory = defaultRequestId } = {}) {
  if (!searchApi || typeof searchApi.search !== "function" || typeof requestIdFactory !== "function") {
    throw new ApplicationNumberSearchIntegrationError("CLIENT_NOT_CONFIGURED");
  }

  const nextRequestId = () => {
    const id = requestIdFactory();
    if (typeof id !== "string" || !UUID_RE.test(id)) {
      throw new ApplicationNumberSearchIntegrationError("INVALID_REQUEST_ID");
    }
    return id;
  };

  return Object.freeze({
    async search({ query, limit = 10 } = {}) {
      if (!validQuery(query) || !Number.isInteger(limit) || limit < 1 || limit > 20) {
        throw new ApplicationNumberSearchIntegrationError("INVALID_REQUEST");
      }
      const result = await searchApi.search({ requestId: nextRequestId(), query, limit });
      return mapResult(result, limit);
    },
  });
}

export function createSupabaseApplicationNumberSearchIntegration({
  supabaseUrl, publicKey, getAccessToken, fetchImpl = globalThis.fetch, requestIdFactory = defaultRequestId,
} = {}) {
  const searchApi = createApplicationNumberSearchApi({ supabaseUrl, publicKey, getAccessToken, fetchImpl });
  return createApplicationNumberSearchIntegration({ searchApi, requestIdFactory });
}
