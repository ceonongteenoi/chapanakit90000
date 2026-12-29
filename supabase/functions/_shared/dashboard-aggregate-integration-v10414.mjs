import { createDashboardAggregateApi } from "./dashboard-aggregate-client-v10412.mjs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])-01$/;
const COUNT_KEYS = [
  "totalCount", "monthlyCount", "submittedCount", "underReviewCount",
  "approvedCount", "rejectedCount", "cancelledCount", "draftCount", "unassignedCount",
];
const ROOT_KEYS = new Set([
  "monthStart", "timezone", ...COUNT_KEYS, "byTambon",
]);
const TAMBON_KEYS = new Set([
  "tambonId", "tambonName", "totalCount", "submittedCount",
  "underReviewCount", "approvedCount", "rejectedCount", "cancelledCount", "draftCount",
]);

export class DashboardAggregateIntegrationError extends Error {
  constructor(code) {
    super(code);
    this.name = "DashboardAggregateIntegrationError";
    this.code = code;
  }
}

function defaultRequestId() {
  const value = globalThis.crypto?.randomUUID?.();
  if (!value) throw new DashboardAggregateIntegrationError("REQUEST_ID_UNAVAILABLE");
  return value;
}

function freezeAggregate(value) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).some(key => !ROOT_KEYS.has(key)) ||
      typeof value.monthStart !== "string" || !MONTH_RE.test(value.monthStart) ||
      typeof value.timezone !== "string" || !value.timezone.trim() || value.timezone.length > 64 ||
      COUNT_KEYS.some(key => !Number.isSafeInteger(value[key]) || value[key] < 0 || value[key] > 1000000000) ||
      !Array.isArray(value.byTambon) || value.byTambon.length > 100) {
    throw new DashboardAggregateIntegrationError("INVALID_AGGREGATE_RESPONSE");
  }

  const seen = new Set();
  const byTambon = value.byTambon.map(item => {
    if (!item || typeof item !== "object" || Array.isArray(item) ||
        Object.keys(item).some(key => !TAMBON_KEYS.has(key)) ||
        !UUID_RE.test(item.tambonId || "") ||
        typeof item.tambonName !== "string" || !item.tambonName.trim() || item.tambonName.length > 120 ||
        COUNT_KEYS.filter(key => key !== "monthlyCount" && key !== "unassignedCount")
          .some(key => !Number.isSafeInteger(item[key]) || item[key] < 0 || item[key] > 1000000000) ||
        seen.has(item.tambonId)) {
      throw new DashboardAggregateIntegrationError("INVALID_AGGREGATE_RESPONSE");
    }
    seen.add(item.tambonId);
    return Object.freeze({
      tambonId: item.tambonId,
      tambonName: item.tambonName,
      totalCount: item.totalCount,
      submittedCount: item.submittedCount,
      underReviewCount: item.underReviewCount,
      approvedCount: item.approvedCount,
      rejectedCount: item.rejectedCount,
      cancelledCount: item.cancelledCount,
      draftCount: item.draftCount,
    });
  });

  return Object.freeze({
    monthStart: value.monthStart,
    timezone: value.timezone,
    totalCount: value.totalCount,
    monthlyCount: value.monthlyCount,
    submittedCount: value.submittedCount,
    underReviewCount: value.underReviewCount,
    approvedCount: value.approvedCount,
    rejectedCount: value.rejectedCount,
    cancelledCount: value.cancelledCount,
    draftCount: value.draftCount,
    unassignedCount: value.unassignedCount,
    byTambon: Object.freeze(byTambon),
  });
}

/**
 * UI-facing adapter for the audited, aggregate-only dashboard read client.
 * It creates a new audit request ID per operation and has no cache, storage,
 * applicant-level data mapping, fallback, or mutation methods.
 */
export function createDashboardAggregateIntegration({ aggregateApi, requestIdFactory = defaultRequestId } = {}) {
  if (!aggregateApi || typeof aggregateApi.read !== "function" || typeof requestIdFactory !== "function") {
    throw new DashboardAggregateIntegrationError("CLIENT_NOT_CONFIGURED");
  }

  const nextRequestId = () => {
    const id = requestIdFactory();
    if (typeof id !== "string" || !UUID_RE.test(id)) {
      throw new DashboardAggregateIntegrationError("INVALID_REQUEST_ID");
    }
    return id;
  };

  return Object.freeze({
    async read({ month, timezone = "Asia/Bangkok", tambonFilter = null } = {}) {
      if (typeof month !== "string" || !MONTH_RE.test(month) ||
          month < "2000-01-01" || month > "2100-12-01" ||
          typeof timezone !== "string" || !timezone.trim() || timezone.length > 64 ||
          !(tambonFilter === null || UUID_RE.test(tambonFilter || ""))) {
        throw new DashboardAggregateIntegrationError("INVALID_REQUEST");
      }
      const result = await aggregateApi.read({
        requestId: nextRequestId(),
        month,
        timezone,
        tambonFilter,
      });
      if (result?.monthStart !== month || result?.timezone !== timezone) {
        throw new DashboardAggregateIntegrationError("INVALID_AGGREGATE_RESPONSE");
      }
      return freezeAggregate(result);
    },
  });
}

export function createSupabaseDashboardAggregateIntegration({
  supabaseUrl, publicKey, getAccessToken, fetchImpl = globalThis.fetch, requestIdFactory = defaultRequestId,
} = {}) {
  const aggregateApi = createDashboardAggregateApi({ supabaseUrl, publicKey, getAccessToken, fetchImpl });
  return createDashboardAggregateIntegration({ aggregateApi, requestIdFactory });
}
