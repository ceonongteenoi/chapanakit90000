import test from "node:test";
import assert from "node:assert/strict";
import { createApplicationListHandler } from "../supabase/functions/application-list/handler.mjs";

const ids = {
  request: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  application: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  tambon: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
};
const envValues = {
  APPLICATION_LIST_ALLOWED_ORIGINS: "https://preview.example.test",
  SUPABASE_URL: "https://project.example.test",
  SUPABASE_ANON_KEY: "public-anon-key",
};
const validRow = {
  id: ids.application, applicationNo: "APP-2569-0001", status: "pending",
  tambonId: ids.tambon, submittedAt: null, createdAt: "2026-12-26T00:00:00Z",
  updatedAt: "2026-12-26T00:00:00Z", applicantName: "ผู้สมัครทดสอบ",
  applicantIdLast4: "1234", fundCount: 1, beneficiaryCount: 1,
};
function clientFactory({ data, error, capture, authError } = {}) {
  return (url, key, options) => {
    capture?.({ url, key, options });
    return {
      auth: { getUser: async token => authError
        ? { data: null, error: authError }
        : { data: { user: { id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd" } }, error: null } },
      rpc: async (name, args) => {
        capture?.({ name, args });
        return { data, error: error || null };
      },
    };
  };
}
function request(body, headers = {}) {
  return new Request("https://edge.example.test/application-list", {
    method: "POST",
    headers: { Authorization: "Bearer caller.jwt", "Content-Type": "application/json",
      Origin: "https://preview.example.test", ...headers },
    body: JSON.stringify(body),
  });
}
const validBody = { request_id: ids.request, tambon_filter: ids.tambon, limit: 25 };

test("uses caller JWT with public anon key and calls the audited list RPC", async () => {
  const calls = [];
  const handler = createApplicationListHandler({
    createClient: clientFactory({ data: { status: "allowed", count: 1, items: [validRow] }, capture: x => calls.push(x) }),
    env: name => envValues[name] || "",
  });
  const response = await handler(request(validBody));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.count, 1);
  assert.equal(body.applications[0].id, ids.application);
  assert.equal(calls[0].key, "public-anon-key");
  assert.equal(calls[0].options.global.headers.Authorization, "Bearer caller.jwt");
  assert.equal(calls[1].name, "v10389_read_application_list_dto");
  assert.deepEqual(calls[1].args, { p_request_id: ids.request, p_tambon_filter: ids.tambon, p_limit: 25 });
});

test("rejects invalid request fields before constructing Supabase client", async () => {
  let constructed = false;
  const handler = createApplicationListHandler({
    createClient: () => { constructed = true; },
    env: name => envValues[name] || "",
  });
  const response = await handler(request({ ...validBody, extra: "not allowed" }));
  assert.equal(response.status, 400);
  assert.equal(constructed, false);
});

test("rejects oversized and malformed UTF-8 request bodies before Supabase access", async () => {
  let constructed = false;
  const handler = createApplicationListHandler({
    createClient: () => { constructed = true; },
    env: name => envValues[name] || "",
  });
  const large = await handler(request({ ...validBody, padding: "x".repeat(5000) }));
  assert.equal(large.status, 413);
  const malformed = new Request("https://edge.example.test/application-list", {
    method: "POST",
    headers: { Authorization: "Bearer caller.jwt", "Content-Type": "application/json", Origin: "https://preview.example.test" },
    body: new Uint8Array([0xc3, 0x28]),
  });
  const badEncoding = await handler(malformed);
  assert.equal(badEncoding.status, 400);
  assert.equal(constructed, false);
});

test("requires authentication, JSON content type, and an approved origin", async () => {
  let constructed = false;
  const handler = createApplicationListHandler({
    createClient: () => { constructed = true; },
    env: name => envValues[name] || "",
  });
  const noAuth = await handler(new Request("https://edge.example.test", {
    method: "POST", headers: { "Content-Type": "application/json", Origin: "https://preview.example.test" }, body: JSON.stringify(validBody),
  }));
  assert.equal(noAuth.status, 401);
  assert.equal((await handler(request(validBody, { "Content-Type": "text/plain" }))).status, 415);
  assert.equal((await handler(request(validBody, { Origin: "https://untrusted.example.test" }))).status, 403);
  assert.equal(constructed, false);
});

test("fails closed when caller session or public Supabase configuration is invalid", async () => {
  const badSession = createApplicationListHandler({
    createClient: clientFactory({ authError: { message: "expired" } }),
    env: name => envValues[name] || "",
  });
  assert.equal((await badSession(request(validBody))).status, 401);
  const noKey = createApplicationListHandler({
    createClient: clientFactory({ data: { status: "allowed", count: 0, items: [] } }),
    env: name => name === "SUPABASE_ANON_KEY" ? "" : envValues[name] || "",
  });
  assert.equal((await noKey(request(validBody))).status, 503);
});

test("returns no-store minimal DTO and never forwards unexpected RPC fields", async () => {
  const handler = createApplicationListHandler({
    createClient: clientFactory({ data: { status: "allowed", count: 1, items: [validRow] } }),
    env: name => envValues[name] || "",
  });
  const response = await handler(request(validBody));
  const body = await response.json();
  assert.equal(response.headers.get("Cache-Control"), "no-store, max-age=0");
  assert.equal("national_id" in body.applications[0], false);
  assert.equal("applicant_data" in body.applications[0], false);
  const leak = createApplicationListHandler({
    createClient: clientFactory({ data: { status: "allowed", count: 1, items: [{ ...validRow, national_id: "must-not-leak" }] } }),
    env: name => envValues[name] || "",
  });
  assert.equal((await leak(request(validBody))).status, 502);
});

test("does not disclose RPC errors or denied responses", async () => {
  const handler = createApplicationListHandler({
    createClient: clientFactory({ data: { status: "denied", reason: "internal-policy-detail" }, error: null }),
    env: name => envValues[name] || "",
  });
  const response = await handler(request(validBody));
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "Application list access was denied" });
});
