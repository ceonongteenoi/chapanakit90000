import test from "node:test";
import assert from "node:assert/strict";
import { ApplicationReviewApiError, createApplicationReviewApi } from "../supabase/functions/_shared/application-review-client.mjs";

const ids = {
  request: "a0400000-0000-4000-8000-000000000101",
  application: "a0400000-0000-4000-8000-000000000001",
  tambon: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  fund: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
};
const review = {
  id: ids.application,
  applicationNo: "V10400-SYNTHETIC-REVIEW",
  status: "submitted",
  tambonId: ids.tambon,
  tambonName: "ตำบลทดสอบ",
  submittedAt: "2026-12-28T00:00:00Z",
  createdAt: "2026-12-28T00:00:00Z",
  updatedAt: "2026-12-28T00:00:00Z",
  applicant: {
    prefix: "นาย",
    firstName: "Synthetic",
    lastName: "Review",
    idLast4: "1234",
    dateOfBirth: "1990-01-02",
    phone: "TEST-PHONE-ONLY",
    address: "Synthetic test address",
    moo: "TEST-MOO",
    tambon: "ตำบลทดสอบ",
    consent: true,
  },
  funds: [{ id: ids.fund, name: "กองทุนทดสอบ" }],
  beneficiaries: [{ position: 1, name: "นาง Synthetic Beneficiary", relationship: "บุตร", age: "22" }],
};
const payload = { application: review };
const config = {
  supabaseUrl: "https://project.example.test",
  publicKey: "e30.eyJyb2xlIjoiYW5vbiJ9.sig",
  getAccessToken: async () => "caller.jwt.token",
};

function makeApi({ response = new Response(JSON.stringify(payload), {
  status: 200, headers: { "Content-Type": "application/json; charset=utf-8" },
}), fetchImpl, getAccessToken } = {}) {
  return createApplicationReviewApi({
    ...config,
    ...(getAccessToken ? { getAccessToken } : {}),
    fetchImpl: fetchImpl || (async () => response),
  });
}

test("sends current caller JWT and public key to the audited review Edge Function", async () => {
  let call;
  const api = makeApi({ fetchImpl: async (url, options) => {
    call = { url, options };
    return new Response(JSON.stringify(payload), { status: 200, headers: { "Content-Type": "application/json" } });
  } });
  const result = await api.review({ applicationId: ids.application, requestId: ids.request });
  assert.equal(call.url, "https://project.example.test/functions/v1/application-review-v10401");
  assert.equal(call.options.method, "POST");
  assert.equal(call.options.headers.Authorization, "Bearer caller.jwt.token");
  assert.equal(call.options.headers.apikey, config.publicKey);
  assert.equal(call.options.credentials, "omit");
  assert.equal(call.options.cache, "no-store");
  assert.deepEqual(JSON.parse(call.options.body), {
    application_id: ids.application,
    request_id: ids.request,
  });
  assert.equal(result.application.applicant.idLast4, "1234");
  assert.equal("idc" in result.application.applicant, false);
});

test("uses a fresh token for every review request", async () => {
  let n = 0;
  const headers = [];
  const api = createApplicationReviewApi({
    ...config,
    getAccessToken: async () => ["first.jwt", "second.jwt"][n++],
    fetchImpl: async (_url, options) => {
      headers.push(options.headers.Authorization);
      return new Response(JSON.stringify(payload), { status: 200, headers: { "Content-Type": "application/json" } });
    },
  });
  await api.review({ applicationId: ids.application, requestId: ids.request });
  await api.review({ applicationId: ids.application, requestId: ids.request });
  assert.deepEqual(headers, ["Bearer first.jwt", "Bearer second.jwt"]);
});

test("rejects invalid IDs before token access or network requests", async () => {
  let tokenReads = 0, requests = 0;
  const api = createApplicationReviewApi({
    ...config,
    getAccessToken: async () => { tokenReads++; return "caller.jwt"; },
    fetchImpl: async () => { requests++; },
  });
  await assert.rejects(api.review({ applicationId: "bad", requestId: ids.request }),
    e => e instanceof ApplicationReviewApiError && e.code === "INVALID_REQUEST");
  await assert.rejects(api.review({ applicationId: ids.application, requestId: "bad" }),
    e => e instanceof ApplicationReviewApiError && e.code === "INVALID_REQUEST");
  assert.equal(tokenReads, 0);
  assert.equal(requests, 0);
});

test("fails closed without an access token", async () => {
  let requests = 0;
  const api = makeApi({
    getAccessToken: async () => null,
    fetchImpl: async () => { requests++; },
  });
  await assert.rejects(api.review({ applicationId: ids.application, requestId: ids.request }),
    e => e.code === "AUTHENTICATION_REQUIRED" && e.status === 401);
  assert.equal(requests, 0);
});

test("normalizes HTTP errors without exposing backend details", async () => {
  const api = makeApi({
    response: new Response(JSON.stringify({ error: "private Postgres policy detail" }), {
      status: 403, headers: { "Content-Type": "application/json" },
    }),
  });
  await assert.rejects(api.review({ applicationId: ids.application, requestId: ids.request }),
    e => e instanceof ApplicationReviewApiError && e.code === "ACCESS_DENIED" && !e.message.includes("private Postgres"));
});

test("rejects sensitive or unexpected application, applicant, fund and beneficiary fields", async () => {
  const bad = [
    { application: { ...review, applicant_data: { idc: "synthetic" } } },
    { application: { ...review, applicant: { ...review.applicant, idc: "synthetic" } } },
    { application: { ...review, applicant: { ...review.applicant, idLast4: "12345" } } },
    { application: { ...review, health: { synthetic: true } } },
    { application: { ...review, beneficiaries: [{ ...review.beneficiaries[0], phone: "private" }] } },
    { application: { ...review, funds: Array.from({ length: 11 }, () => review.funds[0]) } },
    { application: { ...review, beneficiaries: Array.from({ length: 11 }, (_, i) => ({ position: i + 1, name: "x", relationship: "", age: "" })) } },
  ];
  for (const value of bad) {
    const api = makeApi({ response: new Response(JSON.stringify(value), {
      status: 200, headers: { "Content-Type": "application/json" },
    }) });
    await assert.rejects(api.review({ applicationId: ids.application, requestId: ids.request }),
      e => e instanceof ApplicationReviewApiError && e.code === "INVALID_RESPONSE");
  }
});

test("rejects oversized response, invalid dates and non-JSON success responses", async () => {
  const oversized = makeApi({ response: new Response(JSON.stringify({ ...payload, padding: "x".repeat(140000) }), {
    status: 200, headers: { "Content-Type": "application/json" },
  }) });
  await assert.rejects(oversized.review({ applicationId: ids.application, requestId: ids.request }),
    e => e.code === "INVALID_RESPONSE");

  const badDate = makeApi({ response: new Response(JSON.stringify({ application: {
    ...review, applicant: { ...review.applicant, dateOfBirth: "not-a-date" },
  } }), { status: 200, headers: { "Content-Type": "application/json" } }) });
  await assert.rejects(badDate.review({ applicationId: ids.application, requestId: ids.request }),
    e => e.code === "INVALID_RESPONSE");

  const html = makeApi({ response: new Response("<html>login</html>", {
    status: 200, headers: { "Content-Type": "text/html" },
  }) });
  await assert.rejects(html.review({ applicationId: ids.application, requestId: ids.request }),
    e => e.code === "INVALID_RESPONSE");
});

test("rejects insecure URLs and secret/service-role keys", () => {
  for (const options of [
    { supabaseUrl: "http://project.example.test" },
    { supabaseUrl: "https://project.example.test/path" },
    { publicKey: "sb_secret_do_not_use" },
    { publicKey: "e30.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.sig" },
  ]) {
    assert.throws(() => createApplicationReviewApi({ ...config, ...options }),
      e => e instanceof ApplicationReviewApiError && e.code === "CLIENT_NOT_CONFIGURED");
  }
});
