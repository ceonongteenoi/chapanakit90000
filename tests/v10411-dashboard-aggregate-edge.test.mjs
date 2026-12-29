import test from "node:test";
import assert from "node:assert/strict";
import { createDashboardAggregateHandler } from "../supabase/functions/dashboard-aggregate-v10411/handler.mjs";

const ORIGIN = "https://preview.example.test";
const USER_TOKEN = "synthetic-user-access-token";
const REQUEST = {
  request_id: "a0411000-0000-4000-8000-000000000001",
  month: "2027-01-01",
  timezone: "Asia/Bangkok",
  tambon_filter: null,
};
const AGGREGATE = {
  ok: true, monthStart: "2027-01-01", timezone: "Asia/Bangkok",
  totalCount: 18, monthlyCount: 4, submittedCount: 5, underReviewCount: 2,
  approvedCount: 7, rejectedCount: 1, cancelledCount: 1, draftCount: 2,
  unassignedCount: 0,
  byTambon: [{
    tambonId: "a0411000-0000-4000-8000-000000000010",
    tambonName: "บ้านเหล่า", totalCount: 18, submittedCount: 5,
    underReviewCount: 2, approvedCount: 7, rejectedCount: 1,
    cancelledCount: 1, draftCount: 2,
  }],
};

function makeHarness({ aggregate = AGGREGATE, rpcError = null, authError = null, key = "sb_publishable_synthetic" } = {}) {
  const calls = { create: [], rpc: [], auth: [] };
  const handler = createDashboardAggregateHandler({
    env(name) {
      return ({
        DASHBOARD_AGGREGATE_ALLOWED_ORIGINS: ORIGIN,
        SUPABASE_URL: "https://synthetic-project.supabase.co",
        SUPABASE_PUBLISHABLE_KEY: key,
      })[name] || "";
    },
    createClient(...args) {
      calls.create.push(args);
      return {
        auth: { async getUser(token) {
          calls.auth.push(token);
          return authError ? { data: null, error: authError } : { data: { user: { id: "a0411000-0000-4000-8000-000000000099" } }, error: null };
        } },
        async rpc(name, args) {
          calls.rpc.push({ name, args });
          return rpcError ? { data: null, error: rpcError } : { data: aggregate, error: null };
        },
      };
    },
  });
  return { handler, calls };
}

function request(body = REQUEST, { method = "POST", origin = ORIGIN, headers = {}, rawBody } = {}) {
  const h = new Headers({ Authorization: "Bearer " + USER_TOKEN, "Content-Type": "application/json", ...headers });
  if (origin !== null) h.set("Origin", origin);
  return new Request("https://edge.example.test", {
    method, headers: h,
    body: method === "GET" || method === "OPTIONS" ? undefined : (rawBody ?? JSON.stringify(body)),
  });
}

async function payload(response) { return response.json(); }

test("valid caller JWT is forwarded to Auth and aggregate RPC; response is minimized", async () => {
  const { handler, calls } = makeHarness();
  const response = await handler(request());
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store, max-age=0");
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  const body = await payload(response);
  assert.equal(body.totalCount, 18);
  assert.equal(body.byTambon[0].tambonName, "บ้านเหล่า");
  assert.equal("ok" in body, false);
  assert.equal(JSON.stringify(body).includes("applicant_data"), false);
  assert.equal(calls.auth[0], USER_TOKEN);
  assert.equal(calls.rpc[0].name, "v10410_read_dashboard_aggregate");
  assert.deepEqual(calls.rpc[0].args, {
    p_request_id: REQUEST.request_id, p_month: REQUEST.month,
    p_timezone: REQUEST.timezone, p_tambon_filter: null,
  });
  assert.equal(calls.create[0][1], "sb_publishable_synthetic");
  assert.equal(calls.create[0][2].global.headers.Authorization, "Bearer " + USER_TOKEN);
});

test("missing configuration, disallowed origin, and non-POST methods fail closed", async () => {
  const noConfig = createDashboardAggregateHandler({ createClient() {}, env: () => "" });
  assert.equal((await noConfig(request())).status, 503);
  const { handler } = makeHarness();
  assert.equal((await handler(request(REQUEST, { origin: "https://evil.example" }))).status, 403);
  assert.equal((await handler(request(REQUEST, { method: "GET" }))).status, 405);
  assert.equal((await handler(request(REQUEST, { method: "OPTIONS" }))).status, 204);
});

test("authentication and request validation fail before Supabase client construction", async () => {
  const { handler, calls } = makeHarness();
  const noToken = request();
  noToken.headers.delete("Authorization");
  assert.equal((await handler(noToken)).status, 401);
  assert.equal((await handler(request(REQUEST, { headers: { "Content-Type": "text/plain" } }))).status, 415);
  for (const body of [
    { ...REQUEST, extra: "unexpected" },
    { ...REQUEST, month: "2027-02-02" },
    { ...REQUEST, month: "2027-13-01" },
    { ...REQUEST, timezone: "" },
    { ...REQUEST, request_id: "not-a-uuid" },
    { ...REQUEST, tambon_filter: "not-a-uuid" },
  ]) assert.equal((await handler(request(body))).status, 400);
  assert.equal(calls.create.length, 0);
});

test("streamed body size and malformed UTF-8 are rejected", async () => {
  const { handler, calls } = makeHarness();
  assert.equal((await handler(request(REQUEST, { headers: { "Content-Length": "4097" } }))).status, 413);
  const bad = request(REQUEST, { rawBody: new Uint8Array([0xc3, 0x28]) });
  assert.equal((await handler(bad)).status, 400);
  assert.equal(calls.create.length, 0);
});

test("invalid session and denied RPC do not expose backend details", async () => {
  const invalid = makeHarness({ authError: new Error("private auth internals") });
  const invalidResponse = await invalid.handler(request());
  assert.equal(invalidResponse.status, 401);
  assert.doesNotMatch(await invalidResponse.text(), /private auth internals/);
  const denied = makeHarness({ aggregate: { ok: false, reason: "secret detail" } });
  const deniedResponse = await denied.handler(request());
  assert.equal(deniedResponse.status, 403);
  assert.doesNotMatch(await deniedResponse.text(), /secret detail/);
});

test("database and malformed aggregate results are never passed through", async () => {
  const dbFailure = makeHarness({ rpcError: new Error("SQL and schema detail") });
  const dbResponse = await dbFailure.handler(request());
  assert.equal(dbResponse.status, 403);
  assert.doesNotMatch(await dbResponse.text(), /SQL and schema detail/);

  for (const aggregate of [
    { ...AGGREGATE, leakedApplicant: "private" },
    { ...AGGREGATE, totalCount: -1 },
    { ...AGGREGATE, monthlyCount: 1.5 },
    { ...AGGREGATE, byTambon: [{ ...AGGREGATE.byTambon[0], applicantName: "private" }] },
    { ...AGGREGATE, byTambon: [{ ...AGGREGATE.byTambon[0], tambonId: "not-uuid" }] },
  ]) {
    const invalid = makeHarness({ aggregate });
    const response = await invalid.handler(request());
    assert.equal(response.status, 502);
    assert.doesNotMatch(await response.text(), /private/);
  }
});

test("secret and service-role Supabase keys are rejected before client creation", async () => {
  for (const key of ["sb_secret_never", "service_role", "eyJhbGciOiJub25lIn0.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.sig"]) {
    const { handler, calls } = makeHarness({ key });
    assert.equal((await handler(request())).status, 503);
    assert.equal(calls.create.length, 0);
  }
});
