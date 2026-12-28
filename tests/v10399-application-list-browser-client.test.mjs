import test from "node:test";
import assert from "node:assert/strict";
import { ApplicationListApiError, createApplicationListApi } from "../supabase/functions/_shared/application-list-client.mjs";

const ids = {
  request: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  application: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  tambon: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  fund: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
};
const row = {
  id: ids.application,
  applicationNo: "APP-2569-0001",
  status: "submitted",
  tambonId: ids.tambon,
  submittedAt: "2026-12-26T00:00:00Z",
  createdAt: "2026-12-26T00:00:00Z",
  updatedAt: "2026-12-26T00:00:00Z",
  applicantName: "ผู้สมัครทดสอบ",
  funds: [{ id: ids.fund, name: "กองทุนทดสอบ" }],
};
const payload = { applications: [row], totalCount: 1, limit: 25, offset: 0 };
const config = {
  supabaseUrl: "https://project.example.test",
  publicKey: "e30.eyJyb2xlIjoiYW5vbiJ9.sig",
  getAccessToken: async () => "caller.jwt.token",
};

function apiWith({ response = new Response(JSON.stringify(payload), {
  status: 200,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
}), fetchImpl, getAccessToken } = {}) {
  return createApplicationListApi({
    ...config,
    ...(getAccessToken ? { getAccessToken } : {}),
    fetchImpl: fetchImpl || (async () => response),
  });
}

test("sends the current caller JWT and public key to the application-list Edge Function", async () => {
  let call;
  const api = apiWith({ fetchImpl: async (url, options) => {
    call = { url, options };
    return new Response(JSON.stringify(payload), { status: 200, headers: { "Content-Type": "application/json" } });
  } });
  const result = await api.list({
    requestId: ids.request,
    tambonFilter: ids.tambon,
    statusFilter: "submitted",
    limit: 25,
    offset: 0,
  });
  assert.equal(call.url, "https://project.example.test/functions/v1/application-list");
  assert.equal(call.options.method, "POST");
  assert.equal(call.options.headers.Authorization, "Bearer caller.jwt.token");
  assert.equal(call.options.headers.apikey, "e30.eyJyb2xlIjoiYW5vbiJ9.sig");
  assert.equal(call.options.credentials, "omit");
  assert.equal(call.options.cache, "no-store");
  assert.deepEqual(JSON.parse(call.options.body), {
    request_id: ids.request,
    tambon_filter: ids.tambon,
    status_filter: "submitted",
    limit: 25,
    offset: 0,
  });
  assert.equal(result.applications[0].id, ids.application);
  assert.equal(result.applications[0].funds[0].id, ids.fund);
});

test("uses a freshly supplied access token and does not retain credentials", async () => {
  let tokenReads = 0;
  const tokens = ["first.jwt", "second.jwt"];
  const authHeaders = [];
  const api = createApplicationListApi({
    ...config,
    getAccessToken: async () => tokens[tokenReads++],
    fetchImpl: async (_url, options) => {
      authHeaders.push(options.headers.Authorization);
      return new Response(JSON.stringify(payload), { status: 200, headers: { "Content-Type": "application/json" } });
    },
  });
  await api.list({ requestId: ids.request });
  await api.list({ requestId: ids.request });
  assert.deepEqual(authHeaders, ["Bearer first.jwt", "Bearer second.jwt"]);
  assert.equal(tokenReads, 2);
});

test("rejects invalid filters and pagination before reading token or making a request", async () => {
  let tokenReads = 0;
  let requests = 0;
  const api = createApplicationListApi({
    ...config,
    getAccessToken: async () => { tokenReads++; return "caller.jwt"; },
    fetchImpl: async () => { requests++; throw new Error("must not be called"); },
  });
  const invalid = [
    { requestId: "not-a-uuid" },
    { requestId: ids.request, tambonFilter: "bad-id" },
    { requestId: ids.request, statusFilter: "all" },
    { requestId: ids.request, limit: 101 },
    { requestId: ids.request, offset: 5001 },
  ];
  for (const args of invalid) {
    await assert.rejects(api.list(args), error => error instanceof ApplicationListApiError && error.code === "INVALID_REQUEST");
  }
  assert.equal(tokenReads, 0);
  assert.equal(requests, 0);
});

test("fails closed without a current access token", async () => {
  let requests = 0;
  const api = apiWith({
    getAccessToken: async () => null,
    fetchImpl: async () => { requests++; },
  });
  await assert.rejects(api.list({ requestId: ids.request }), error =>
    error instanceof ApplicationListApiError && error.code === "AUTHENTICATION_REQUIRED" && error.status === 401);
  assert.equal(requests, 0);
});

test("normalizes HTTP errors without disclosing server response bodies", async () => {
  const api = apiWith({
    response: new Response(JSON.stringify({ error: "private Postgres policy detail" }), {
      status: 403,
      headers: { "Content-Type": "application/json" },
    }),
  });
  await assert.rejects(api.list({ requestId: ids.request }), error =>
    error instanceof ApplicationListApiError && error.code === "ACCESS_DENIED" &&
    !error.message.includes("private Postgres"));
});

test("rejects unexpected or sensitive response keys", async () => {
  const invalidPayloads = [
    { ...payload, raw: "unexpected" },
    { ...payload, applications: [{ ...row, applicant_data: { idc: "synthetic-only-marker" } }] },
    { ...payload, applications: [{ ...row, idc: "synthetic-only-marker" }] },
    { ...payload, applications: [{ ...row, funds: Array.from({ length: 11 }, () => row.funds[0]) }] },
    { ...payload, applications: [{ ...row, funds: [{ ...row.funds[0], private_note: "unexpected" }] }] },
    { ...payload, applications: [{ ...row, createdAt: "not-a-date" }] },
  ];
  for (const invalid of invalidPayloads) {
    const api = apiWith({ response: new Response(JSON.stringify(invalid), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }) });
    await assert.rejects(api.list({ requestId: ids.request }), error =>
      error instanceof ApplicationListApiError && error.code === "INVALID_RESPONSE");
  }
});

test("rejects non-JSON success responses and network failures", async () => {
  const html = apiWith({ response: new Response("<html>login</html>", {
    status: 200,
    headers: { "Content-Type": "text/html" },
  }) });
  await assert.rejects(html.list({ requestId: ids.request }), error => error.code === "INVALID_RESPONSE");

  const offline = apiWith({ fetchImpl: async () => { throw new Error("private network detail"); } });
  await assert.rejects(offline.list({ requestId: ids.request }), error =>
    error instanceof ApplicationListApiError && error.code === "NETWORK_ERROR" &&
    !error.message.includes("private network"));
});

test("rejects insecure, path-qualified Supabase URLs and missing or secret configuration", () => {
  for (const options of [
    { supabaseUrl: "http://project.example.test" },
    { supabaseUrl: "https://project.example.test/unexpected-path" },
    { publicKey: "" },
    { publicKey: "sb_secret_do_not_use" },
    { publicKey: "e30.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.sig" },
  ]) {
    assert.throws(() => createApplicationListApi({ ...config, ...options }),
      error => error instanceof ApplicationListApiError && error.code === "CLIENT_NOT_CONFIGURED");
  }
  assert.doesNotThrow(() => createApplicationListApi({ ...config, publicKey: "sb_publishable_test_public_key" }));
});

test("bounds streamed response bodies before JSON parsing", async () => {
  const oversized = apiWith({
    response: new Response(JSON.stringify({ ...payload, padding: "x".repeat(140000) }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }),
  });
  await assert.rejects(oversized.list({ requestId: ids.request }), error =>
    error instanceof ApplicationListApiError && error.code === "INVALID_RESPONSE");
});


test("rejects a successful response with no declared JSON content type", async () => {
  const api = apiWith({
    response: new Response(JSON.stringify(payload), { status: 200 }),
  });
  await assert.rejects(api.list({ requestId: ids.request }), error =>
    error instanceof ApplicationListApiError && error.code === "INVALID_RESPONSE");
});
