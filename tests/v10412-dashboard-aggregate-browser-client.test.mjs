import test from "node:test";
import assert from "node:assert/strict";
import { createDashboardAggregateApi } from "../supabase/functions/_shared/dashboard-aggregate-client-v10412.mjs";

const config = { supabaseUrl: "https://synthetic-project.supabase.co", publicKey: "sb_publishable_synthetic" };
const input = { requestId: "a0412000-0000-4000-8000-000000000001", month: "2027-01-01", timezone: "Asia/Bangkok", tambonFilter: null };
const sample = {
  monthStart: input.month, timezone: input.timezone, totalCount: 20, monthlyCount: 4,
  submittedCount: 5, underReviewCount: 3, approvedCount: 8, rejectedCount: 1,
  cancelledCount: 1, draftCount: 2, unassignedCount: 0,
  byTambon: [{
    tambonId: "a0412000-0000-4000-8000-000000000010", tambonName: "บ้านเหล่า",
    totalCount: 20, submittedCount: 5, underReviewCount: 3, approvedCount: 8,
    rejectedCount: 1, cancelledCount: 1, draftCount: 2,
  }],
};
function make({ body = sample, status = 200, getAccessToken, fetchImpl } = {}) {
  const calls = [];
  const api = createDashboardAggregateApi({
    ...config, getAccessToken: getAccessToken || (async () => "fresh-user-token"),
    fetchImpl: fetchImpl || (async (url, init) => {
      calls.push({ url, init });
      return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });
    }),
  });
  return { api, calls };
}

test("sends only aggregate parameters with current caller JWT", async () => {
  const { api, calls } = make();
  const result = await api.read(input);
  assert.equal(result.totalCount, 20);
  assert.equal(result.byTambon[0].tambonName, "บ้านเหล่า");
  assert.equal(calls[0].url, config.supabaseUrl + "/functions/v1/dashboard-aggregate-v10411");
  assert.equal(calls[0].init.credentials, "omit");
  assert.equal(calls[0].init.cache, "no-store");
  assert.equal(calls[0].init.headers.Authorization, "Bearer fresh-user-token");
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    request_id: input.requestId, month: input.month, timezone: input.timezone, tambon_filter: null,
  });
});

test("requests a fresh access token for each operation", async () => {
  let count = 0;
  const { api } = make({ getAccessToken: async () => "token-" + (++count) });
  await api.read(input);
  await api.read({ ...input, requestId: "a0412000-0000-4000-8000-000000000002" });
  assert.equal(count, 2);
});

test("rejects malformed request and missing token before fetch", async () => {
  let fetchCount = 0;
  const { api } = make({ fetchImpl: async () => { fetchCount++; return new Response("{}"); } });
  for (const value of [
    { ...input, month: "2027-01-02" }, { ...input, month: "2027-13-01" },
    { ...input, requestId: "bad" }, { ...input, timezone: "" }, { ...input, tambonFilter: "bad" },
  ]) await assert.rejects(api.read(value), e => e.code === "INVALID_REQUEST");
  const noToken = make({ getAccessToken: async () => "" });
  await assert.rejects(noToken.api.read(input), e => e.code === "AUTHENTICATION_REQUIRED");
  assert.equal(fetchCount, 0);
});

test("rejects secret keys and unsafe Supabase URLs", () => {
  for (const options of [
    { ...config, publicKey: "sb_secret_private" }, { ...config, publicKey: "service_role" },
    { ...config, supabaseUrl: "http://remote.example" },
    { ...config, publicKey: "eyJhbGciOiJub25lIn0.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.sig" },
  ]) assert.throws(() => createDashboardAggregateApi({ ...options, getAccessToken: async () => "x" }), e => e.code === "CLIENT_NOT_CONFIGURED");
});

test("rejects extra fields, bad counts, mismatched month and duplicate tambons", async () => {
  const bad = [
    { ...sample, applicant_data: { idc: "private" } }, { ...sample, totalCount: -1 },
    { ...sample, monthlyCount: 1.5 }, { ...sample, monthStart: "2026-12-01" },
    { ...sample, byTambon: [sample.byTambon[0], sample.byTambon[0]] },
    { ...sample, byTambon: [{ ...sample.byTambon[0], applicantName: "private" }] },
  ];
  for (const body of bad) {
    const { api } = make({ body });
    await assert.rejects(api.read(input), e => e.code === "INVALID_RESPONSE");
  }
});

test("normalizes server/network failures and enforces response size", async () => {
  const denied = make({ status: 403, body: { error: "hidden" } });
  await assert.rejects(denied.api.read(input), e => e.code === "ACCESS_DENIED" && e.status === 403);
  const network = make({ fetchImpl: async () => { throw new Error("private backend detail"); } });
  await assert.rejects(network.api.read(input), e => e.code === "NETWORK_ERROR");
  const oversized = make({ fetchImpl: async () => new Response("x".repeat(70000), {
    headers: { "Content-Type": "application/json", "Content-Length": "70000" },
  }) });
  await assert.rejects(oversized.api.read(input), e => e.code === "INVALID_RESPONSE");
});
