import test from "node:test";
import assert from "node:assert/strict";
import { createApplicationNumberSearchHandler } from "../supabase/functions/application-number-search-v10420/handler.mjs";

const ORIGIN = "https://preview.example.test";
const TOKEN = "synthetic-caller-token";
const REQUEST = {
  request_id: "a0420000-0000-4000-8000-000000000001",
  query: "V10419-",
  limit: 10,
};
const RESULT = {
  ok: true,
  limit: 10,
  items: [{
    id: "a0420000-0000-4000-8000-000000000010",
    applicationNo: "V10419-BAN-LAO-001",
    status: "submitted",
    tambonId: "a0420000-0000-4000-8000-000000000011",
    submittedAt: "2026-12-29T01:00:00Z",
    createdAt: "2026-12-29T01:00:00Z",
  }],
};

function harness({ data = RESULT, rpcError = null, authError = null, key = "sb_publishable_synthetic" } = {}) {
  const calls = { create: [], auth: [], rpc: [] };
  const handler = createApplicationNumberSearchHandler({
    env(name) {
      return ({
        APPLICATION_NUMBER_SEARCH_ALLOWED_ORIGINS: ORIGIN,
        SUPABASE_URL: "https://synthetic-project.supabase.co",
        SUPABASE_PUBLISHABLE_KEY: key,
      })[name] || "";
    },
    createClient(...args) {
      calls.create.push(args);
      return {
        auth: { async getUser(token) {
          calls.auth.push(token);
          return authError ? { data: null, error: authError } : { data: { user: { id: "a0420000-0000-4000-8000-000000000099" } }, error: null };
        } },
        async rpc(name, args) {
          calls.rpc.push({ name, args });
          return rpcError ? { data: null, error: rpcError } : { data, error: null };
        },
      };
    },
  });
  return { handler, calls };
}
function request(body = REQUEST, { method = "POST", origin = ORIGIN, headers = {}, rawBody } = {}) {
  const h = new Headers({ Authorization: "Bearer " + TOKEN, "Content-Type": "application/json", ...headers });
  if (origin !== null) h.set("Origin", origin);
  return new Request("https://edge.example.test", {
    method, headers: h,
    body: method === "GET" || method === "OPTIONS" ? undefined : (rawBody ?? JSON.stringify(body)),
  });
}

test("valid caller JWT reaches Auth and exact application-number RPC; response is minimal", async () => {
  const { handler, calls } = harness();
  const response = await handler(request());
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store, max-age=0");
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  const body = await response.json();
  assert.equal(body.items[0].applicationNo, "V10419-BAN-LAO-001");
  assert.equal("ok" in body, false);
  assert.equal(JSON.stringify(body).includes("applicant_data"), false);
  assert.equal(JSON.stringify(body).includes("Synthetic Applicant"), false);
  assert.equal(calls.auth[0], TOKEN);
  assert.equal(calls.rpc[0].name, "v10419_search_applications_by_number");
  assert.deepEqual(calls.rpc[0].args, {
    p_request_id: REQUEST.request_id, p_query: REQUEST.query, p_limit: REQUEST.limit,
  });
  assert.equal(calls.create[0][1], "sb_publishable_synthetic");
  assert.equal(calls.create[0][2].global.headers.Authorization, "Bearer " + TOKEN);
});

test("missing config, disallowed origin, method and preflight fail closed", async () => {
  const noConfig = createApplicationNumberSearchHandler({ createClient() {}, env: () => "" });
  assert.equal((await noConfig(request())).status, 503);
  const { handler } = harness();
  assert.equal((await handler(request(REQUEST, { origin: "https://evil.example" }))).status, 403);
  assert.equal((await handler(request(REQUEST, { method: "GET" }))).status, 405);
  assert.equal((await handler(request(REQUEST, { method: "OPTIONS" }))).status, 204);
});

test("invalid auth, content type and bounded query fail before client creation", async () => {
  const { handler, calls } = harness();
  const noToken = request();
  noToken.headers.delete("Authorization");
  assert.equal((await handler(noToken)).status, 401);
  assert.equal((await handler(request(REQUEST, { headers: { "Content-Type": "text/plain" } }))).status, 415);
  for (const body of [
    { ...REQUEST, extra: "x" },
    { ...REQUEST, request_id: "bad" },
    { ...REQUEST, query: "AB" },
    { ...REQUEST, query: "V10419%" },
    { ...REQUEST, query: "V10419_" },
    { ...REQUEST, query: "V10419\\" },
    { ...REQUEST, query: "V104 19" },
    { ...REQUEST, limit: 21 },
  ]) assert.equal((await handler(request(body))).status, 400);
  assert.equal(calls.create.length, 0);
});

test("oversized body and malformed UTF-8 are rejected before client creation", async () => {
  const { handler, calls } = harness();
  assert.equal((await handler(request(REQUEST, { headers: { "Content-Length": "4097" } }))).status, 413);
  const bad = request(REQUEST, { rawBody: new Uint8Array([0xc3, 0x28]) });
  assert.equal((await handler(bad)).status, 400);
  assert.equal(calls.create.length, 0);
});

test("invalid caller session and denied RPC do not reveal backend details", async () => {
  const invalid = harness({ authError: new Error("private auth detail") });
  const invalidResponse = await invalid.handler(request());
  assert.equal(invalidResponse.status, 401);
  assert.doesNotMatch(await invalidResponse.text(), /private auth detail/);
  const denied = harness({ data: { ok: false, reason: "secret database reason" } });
  const deniedResponse = await denied.handler(request());
  assert.equal(deniedResponse.status, 403);
  assert.doesNotMatch(await deniedResponse.text(), /secret database reason/);
});

test("database errors and malformed result DTOs never pass through", async () => {
  const dbError = harness({ rpcError: new Error("private SQL details") });
  const failed = await dbError.handler(request());
  assert.equal(failed.status, 403);
  assert.doesNotMatch(await failed.text(), /private SQL details/);
  for (const data of [
    { ...RESULT, extra: "leak" },
    { ...RESULT, items: [{ ...RESULT.items[0], applicantName: "Private Person" }] },
    { ...RESULT, items: [{ ...RESULT.items[0], id: "bad" }] },
    { ...RESULT, items: [{ ...RESULT.items[0], status: "unknown" }] },
    { ...RESULT, items: [{ ...RESULT.items[0], applicationNo: "x".repeat(81) }] },
    { ...RESULT, limit: 0 },
    { ...RESULT, items: Array(21).fill(RESULT.items[0]), limit: 20 },
  ]) {
    const bad = harness({ data });
    const response = await bad.handler(request());
    assert.equal(response.status, 502);
    assert.doesNotMatch(await response.text(), /Private Person/);
  }
});

test("secret and service-role keys are rejected before client construction", async () => {
  for (const key of [
    "sb_secret_private",
    "service_role",
    "eyJhbGciOiJub25lIn0.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.sig",
  ]) {
    const { handler, calls } = harness({ key });
    assert.equal((await handler(request())).status, 503);
    assert.equal(calls.create.length, 0);
  }
});
