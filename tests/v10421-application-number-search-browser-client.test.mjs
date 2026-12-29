import test from "node:test";
import assert from "node:assert/strict";
import { createApplicationNumberSearchApi } from "../supabase/functions/_shared/application-number-search-client-v10421.mjs";

const config = { supabaseUrl: "https://synthetic-project.supabase.co", publicKey: "sb_publishable_synthetic" };
const input = { requestId: "a0421000-0000-4000-8000-000000000001", query: "V10419-", limit: 10 };
const sample = {
  limit: 10,
  items: [{
    id: "a0421000-0000-4000-8000-000000000010",
    applicationNo: "V10419-BAN-LAO-001",
    status: "submitted",
    tambonId: "a0421000-0000-4000-8000-000000000011",
    submittedAt: "2026-12-29T01:00:00Z",
    createdAt: "2026-12-29T01:00:00Z",
  }],
};
function harness({ body = sample, status = 200, getAccessToken, fetchImpl } = {}) {
  const calls = [];
  const api = createApplicationNumberSearchApi({
    ...config,
    getAccessToken: getAccessToken || (async () => "fresh-caller-token"),
    fetchImpl: fetchImpl || (async (url, init) => {
      calls.push({ url, init });
      return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });
    }),
  });
  return { api, calls };
}

test("sends only bounded application-number query with the current caller JWT", async () => {
  const { api, calls } = harness();
  const result = await api.search(input);
  assert.equal(result.items[0].applicationNo, "V10419-BAN-LAO-001");
  assert.equal(calls[0].url, config.supabaseUrl + "/functions/v1/application-number-search-v10420");
  assert.equal(calls[0].init.credentials, "omit");
  assert.equal(calls[0].init.cache, "no-store");
  assert.equal(calls[0].init.headers.Authorization, "Bearer fresh-caller-token");
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    request_id: input.requestId, query: input.query, limit: input.limit,
  });
  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.items), true);
});

test("requests a fresh access token for every search", async () => {
  let n = 0;
  const { api } = harness({ getAccessToken: async () => "caller-" + (++n) });
  await api.search(input);
  await api.search({ ...input, requestId: "a0421000-0000-4000-8000-000000000002" });
  assert.equal(n, 2);
});

test("rejects malformed query, request ID, limit and missing token before fetch", async () => {
  let calls = 0;
  const { api } = harness({ fetchImpl: async () => { calls++; return new Response("{}"); } });
  for (const value of [
    { ...input, query: "AB" }, { ...input, query: "V10419%" },
    { ...input, query: "V10419_" }, { ...input, query: "V10419\\" },
    { ...input, query: "V104 19" }, { ...input, query: " V10419-" },
    { ...input, requestId: "bad" }, { ...input, limit: 21 },
  ]) await assert.rejects(api.search(value), e => e.code === "INVALID_REQUEST");
  const noToken = harness({ getAccessToken: async () => "" });
  await assert.rejects(noToken.api.search(input), e => e.code === "AUTHENTICATION_REQUIRED");
  assert.equal(calls, 0);
});

test("rejects secret keys and unsafe Supabase URLs", () => {
  for (const options of [
    { ...config, publicKey: "sb_secret_private" },
    { ...config, publicKey: "service_role" },
    { ...config, publicKey: "eyJhbGciOiJub25lIn0.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.sig" },
    { ...config, supabaseUrl: "http://remote.example" },
  ]) assert.throws(() => createApplicationNumberSearchApi({
    ...options, getAccessToken: async () => "x",
  }), e => e.code === "CLIENT_NOT_CONFIGURED");
});

test("rejects extra PII fields, invalid rows, duplicate IDs and malformed counts", async () => {
  const bad = [
    { ...sample, applicant_data: { idc: "private" } },
    { ...sample, items: [{ ...sample.items[0], applicantName: "Private Person" }] },
    { ...sample, items: [{ ...sample.items[0], id: "bad" }] },
    { ...sample, items: [{ ...sample.items[0], status: "unknown" }] },
    { ...sample, items: [{ ...sample.items[0], tambonId: "bad" }] },
    { ...sample, items: [sample.items[0], sample.items[0]] },
    { ...sample, limit: 0 },
    { ...sample, items: Array(21).fill(sample.items[0]), limit: 20 },
  ];
  for (const body of bad) {
    const { api } = harness({ body });
    await assert.rejects(api.search(input), e => e.code === "INVALID_RESPONSE");
  }
});

test("normalizes HTTP/network failures and enforces response size", async () => {
  const denied = harness({ status: 403, body: { error: "private" } });
  await assert.rejects(denied.api.search(input), e => e.code === "ACCESS_DENIED" && e.status === 403);
  const network = harness({ fetchImpl: async () => { throw new Error("private network detail"); } });
  await assert.rejects(network.api.search(input), e => e.code === "NETWORK_ERROR");
  const oversized = harness({ fetchImpl: async () => new Response("x".repeat(70000), {
    headers: { "Content-Type": "application/json", "Content-Length": "70000" },
  }) });
  await assert.rejects(oversized.api.search(input), e => e.code === "INVALID_RESPONSE");
});
