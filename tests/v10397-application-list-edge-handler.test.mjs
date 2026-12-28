import test from "node:test";
import assert from "node:assert/strict";
import { createApplicationListHandler } from "../supabase/functions/application-list/handler.mjs";

const ids = {
  request: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  application: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  tambon: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  fund: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
};
const envValues = {
  APPLICATION_LIST_ALLOWED_ORIGINS: "https://preview.example.test",
  SUPABASE_URL: "https://project.example.test",
  SUPABASE_ANON_KEY: "public-anon-key",
};
const validRow = {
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
const validData = { ok: true, items: [validRow], totalCount: 1, limit: 25, offset: 0 };
const validBody = {
  request_id: ids.request,
  tambon_filter: ids.tambon,
  status_filter: "submitted",
  limit: 25,
  offset: 0,
};

function clientFactory({ data = validData, error = null, capture, authError = null } = {}) {
  return (url, key, options) => {
    capture?.({ url, key, options });
    return {
      auth: {
        getUser: async token => authError
          ? { data: null, error: authError }
          : { data: { user: { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee" } }, error: null },
      },
      rpc: async (name, args) => {
        capture?.({ name, args });
        return { data, error };
      },
    };
  };
}

function request(body, headers = {}) {
  return new Request("https://edge.example.test/application-list", {
    method: "POST",
    headers: {
      Authorization: "Bearer caller.jwt",
      "Content-Type": "application/json",
      Origin: "https://preview.example.test",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

test("uses caller JWT with public key and invokes the V103.96 audited list RPC", async () => {
  const calls = [];
  const handler = createApplicationListHandler({
    createClient: clientFactory({ capture: value => calls.push(value) }),
    env: name => envValues[name] || "",
  });
  const response = await handler(request(validBody));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.totalCount, 1);
  assert.equal(body.applications[0].id, ids.application);
  assert.equal(calls[0].key, "public-anon-key");
  assert.equal(calls[0].options.global.headers.Authorization, "Bearer caller.jwt");
  assert.equal(calls[1].name, "v10396_read_application_list");
  assert.deepEqual(calls[1].args, {
    p_request_id: ids.request,
    p_tambon_filter: ids.tambon,
    p_status_filter: "submitted",
    p_limit: 25,
    p_offset: 0,
  });
});

test("rejects unknown request fields and invalid filters before Supabase client creation", async () => {
  let constructed = false;
  const handler = createApplicationListHandler({
    createClient: () => { constructed = true; },
    env: name => envValues[name] || "",
  });
  const extra = await handler(request({ ...validBody, national_id: "not-allowed" }));
  const invalidStatus = await handler(request({ ...validBody, status_filter: "everything" }));
  const excessiveOffset = await handler(request({ ...validBody, offset: 5001 }));
  assert.equal(extra.status, 400);
  assert.equal(invalidStatus.status, 400);
  assert.equal(excessiveOffset.status, 400);
  assert.equal(constructed, false);
});

test("rejects oversized and malformed UTF-8 bodies before Supabase access", async () => {
  let constructed = false;
  const handler = createApplicationListHandler({
    createClient: () => { constructed = true; },
    env: name => envValues[name] || "",
  });
  const large = await handler(request({ ...validBody, padding: "x".repeat(5000) }));
  assert.equal(large.status, 413);
  const malformed = new Request("https://edge.example.test/application-list", {
    method: "POST",
    headers: {
      Authorization: "Bearer caller.jwt",
      "Content-Type": "application/json",
      Origin: "https://preview.example.test",
    },
    body: new Uint8Array([0xc3, 0x28]),
  });
  assert.equal((await handler(malformed)).status, 400);
  assert.equal(constructed, false);
});

test("requires authentication, JSON content type, and approved origin", async () => {
  let constructed = false;
  const handler = createApplicationListHandler({
    createClient: () => { constructed = true; },
    env: name => envValues[name] || "",
  });
  const noAuth = await handler(new Request("https://edge.example.test", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://preview.example.test" },
    body: JSON.stringify(validBody),
  }));
  assert.equal(noAuth.status, 401);
  assert.equal((await handler(request(validBody, { "Content-Type": "text/plain" }))).status, 415);
  assert.equal((await handler(request(validBody, { Origin: "https://untrusted.example.test" }))).status, 403);
  assert.equal(constructed, false);
});

test("fails closed for invalid session and missing public Supabase configuration", async () => {
  const badSession = createApplicationListHandler({
    createClient: clientFactory({ authError: { message: "expired" } }),
    env: name => envValues[name] || "",
  });
  assert.equal((await badSession(request(validBody))).status, 401);
  const noKey = createApplicationListHandler({
    createClient: clientFactory(),
    env: name => name === "SUPABASE_ANON_KEY" ? "" : envValues[name] || "",
  });
  assert.equal((await noKey(request(validBody))).status, 503);
});

test("returns no-store allowlisted DTO and rejects raw applicant or unexpected RPC fields", async () => {
  const handler = createApplicationListHandler({
    createClient: clientFactory(),
    env: name => envValues[name] || "",
  });
  const response = await handler(request(validBody));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store, max-age=0");
  assert.equal(body.applications[0].funds.length, 1);
  assert.equal("idc" in body.applications[0], false);
  assert.equal("applicant_data" in body.applications[0], false);

  const leaked = createApplicationListHandler({
    createClient: clientFactory({ data: { ...validData, items: [{ ...validRow, idc: "synthetic-marker" }] } }),
    env: name => envValues[name] || "",
  });
  assert.equal((await leaked(request(validBody))).status, 502);
});

test("rejects oversized nested fund arrays and invalid timestamp fields", async () => {
  const tooManyFunds = createApplicationListHandler({
    createClient: clientFactory({ data: { ...validData, items: [{ ...validRow, funds: Array.from({ length: 11 }, (_, i) => ({ id: ids.fund, name: String(i) })) }] } }),
    env: name => envValues[name] || "",
  });
  const badTime = createApplicationListHandler({
    createClient: clientFactory({ data: { ...validData, items: [{ ...validRow, createdAt: "not-a-time" }] } }),
    env: name => envValues[name] || "",
  });
  assert.equal((await tooManyFunds(request(validBody))).status, 502);
  assert.equal((await badTime(request(validBody))).status, 502);
});

test("does not disclose RPC errors or internal denial details", async () => {
  const denied = createApplicationListHandler({
    createClient: clientFactory({ data: { ok: false, items: [] } }),
    env: name => envValues[name] || "",
  });
  const response = await denied(request(validBody));
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "Application list access was denied" });

  const dbFailure = createApplicationListHandler({
    createClient: clientFactory({ data: null, error: { message: "private database detail" } }),
    env: name => envValues[name] || "",
  });
  assert.equal((await dbFailure(request(validBody))).status, 403);
});
