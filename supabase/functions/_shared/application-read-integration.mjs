import { createApplicationListApi } from "./application-list-client.mjs";
import { createApplicationReviewApi } from "./application-review-client.mjs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class ApplicationReadIntegrationError extends Error {
  constructor(code) { super(code); this.name = "ApplicationReadIntegrationError"; this.code = code; }
}

function defaultRequestId() {
  const value = globalThis.crypto?.randomUUID?.();
  if (!value) throw new ApplicationReadIntegrationError("REQUEST_ID_UNAVAILABLE");
  return value;
}

function listRow(row) {
  return Object.freeze({
    id: row.id, applicationNo: row.applicationNo, status: row.status, tambonId: row.tambonId,
    submittedAt: row.submittedAt, createdAt: row.createdAt, updatedAt: row.updatedAt,
    applicantName: row.applicantName,
    funds: Object.freeze(row.funds.map(fund => Object.freeze({ id: fund.id, name: fund.name }))),
  });
}

function reviewRecord(value) {
  const a = value.application;
  return Object.freeze({
    id: a.id, applicationNo: a.applicationNo, status: a.status, tambonId: a.tambonId, tambonName: a.tambonName,
    submittedAt: a.submittedAt, createdAt: a.createdAt, updatedAt: a.updatedAt,
    applicant: Object.freeze({
      prefix: a.applicant.prefix, firstName: a.applicant.firstName, lastName: a.applicant.lastName,
      idLast4: a.applicant.idLast4, dateOfBirth: a.applicant.dateOfBirth, phone: a.applicant.phone,
      address: a.applicant.address, moo: a.applicant.moo, tambon: a.applicant.tambon, consent: a.applicant.consent,
    }),
    funds: Object.freeze(a.funds.map(fund => Object.freeze({ id: fund.id, name: fund.name }))),
    beneficiaries: Object.freeze(a.beneficiaries.map(item => Object.freeze({
      position: item.position, name: item.name, relationship: item.relationship, age: item.age,
    }))),
  });
}

/**
 * UI-facing adapter for audited caller-JWT application read APIs.
 * No cache, persistence, browser storage, raw applicant_data mapping, KV fallback, or writes.
 */
export function createApplicationReadIntegration({ listApi, reviewApi, requestIdFactory = defaultRequestId }) {
  if (!listApi || typeof listApi.list !== "function" || !reviewApi || typeof reviewApi.review !== "function" ||
      typeof requestIdFactory !== "function") throw new ApplicationReadIntegrationError("CLIENT_NOT_CONFIGURED");

  const nextRequestId = () => {
    const id = requestIdFactory();
    if (typeof id !== "string" || !UUID_RE.test(id)) throw new ApplicationReadIntegrationError("INVALID_REQUEST_ID");
    return id;
  };

  return Object.freeze({
    async list({ tambonFilter = null, statusFilter = null, limit = 50, offset = 0 } = {}) {
      const result = await listApi.list({ requestId: nextRequestId(), tambonFilter, statusFilter, limit, offset });
      return Object.freeze({
        applications: Object.freeze(result.applications.map(listRow)),
        totalCount: result.totalCount, limit: result.limit, offset: result.offset,
      });
    },
    async review(applicationId) {
      if (typeof applicationId !== "string" || !UUID_RE.test(applicationId))
        throw new ApplicationReadIntegrationError("INVALID_APPLICATION_ID");
      return reviewRecord(await reviewApi.review({ applicationId, requestId: nextRequestId() }));
    },
  });
}

export function createSupabaseApplicationReadIntegration({
  supabaseUrl, publicKey, getAccessToken, fetchImpl = globalThis.fetch, requestIdFactory = defaultRequestId,
} = {}) {
  const config = { supabaseUrl, publicKey, getAccessToken, fetchImpl };
  return createApplicationReadIntegration({
    listApi: createApplicationListApi(config),
    reviewApi: createApplicationReviewApi(config),
    requestIdFactory,
  });
}
