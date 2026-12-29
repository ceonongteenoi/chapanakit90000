import test from "node:test";
import assert from "node:assert/strict";
import {
  ApplicationNumberSearchIntegrationError,
  createApplicationNumberSearchIntegration,
  createSupabaseApplicationNumberSearchIntegration,
} from "../supabase/functions/_shared/application-number-search-integration-v10422.mjs";

const ids = {
  request1: "a0422000-0000-4000-8000-000000000001",
  request2: "a0422000-0000-4000-8000-000000000002",
  application: "a0422000-0000-4000-8000-000000000010",
  tambon: "a0422000-0000-4000-8000-000000000011",
};
const sample = {
  limit: 10,
  items: [{
    id: ids.application, applicationNo: "V10419-BAN-LAO-001", status: "submitted",
    tambonId: ids.tambon, submittedAt: "2026-12-29T01:00:00Z", createdAt: "2026-12-29T01:00:00Z",
  }],
};
function fixture({ result = sample } = {}) {
  const calls = [];
  const requestIds = [ids.request1, ids.request2];
  const integration = createApplicationNumberSearchIntegration({
    searchApi: { search: async args => { calls.push(args); return result; } },
    requestIdFactory: () => requestIds.shift(),
  });
  return { integration, calls };
}

test("maps audited search results to an immutable minimal UI model", async () => {
  const { integration, calls } = fixture();
  const result = await integration.search({ query: "V10419-", limit: 10 });
  assert.deepEqual(calls[0], { requestId: ids.request1, query: "V10419-", limit: 10 });
  assert.equal(result.items[0].applicationNo, "V10419-BAN-LAO-001");
  assert.equal(result.items[0].tambonId, ids.tambon);
  assert.equal("applicantName" in result.items[0], false);
  assert.equal("idc" in result.items[0], false);
  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.items), true);
  assert.equal(Object.isFrozen(result.items[0]), true);
});

test("creates a new audit request ID for each search and does not cache", async () => {
  const { integration, calls } = fixture();
  await integration.search({ query: "V10419-" });
  await integration.search({ query: "V10419-", limit: 10 });
  assert.equal(calls[0].requestId, ids.request1);
  assert.equal(calls[1].requestId, ids.request2);
  assert.equal(calls.length, 2);
  await assert.rejects(integration.search({ query: "V10419-" }), e => e.code === "INVALID_REQUEST_ID");
});

test("rejects invalid query and limit before invoking the search client", async () => {
  let calls = 0;
  const integration = createApplicationNumberSearchIntegration({
    searchApi: { search: async () => { calls++; return sample; } },
    requestIdFactory: () => ids.request1,
  });
  for (const input of [
    { query: "AB" }, { query: "V10419%" }, { query: "V10419_" },
    { query: "V10419\\" }, { query: "V104 19" }, { query: " V10419-" },
    { query: "V10419-", limit: 21 },
  ]) await assert.rejects(integration.search(input), e =>
    e instanceof ApplicationNumberSearchIntegrationError && e.code === "INVALID_REQUEST");
  assert.equal(calls, 0);
});

test("rejects malformed or expanded result DTOs", async () => {
  const invalid = [
    { ...sample, limit: 9 },
    { ...sample, items: [{ ...sample.items[0], applicantName: "Private" }] },
    { ...sample, items: [{ ...sample.items[0], id: "bad" }] },
    { ...sample, items: [{ ...sample.items[0], status: "unknown" }] },
    { ...sample, items: [{ ...sample.items[0], createdAt: "not-a-date" }] },
    { ...sample, extra: "unexpected" },
    { ...sample, items: [sample.items[0], sample.items[0]] },
    { ...sample, items: Array(11).fill(sample.items[0]) },
  ];
  for (const result of invalid) {
    const { integration } = fixture({ result });
    await assert.rejects(integration.search({ query: "V10419-" }),
      e => e instanceof ApplicationNumberSearchIntegrationError && e.code === "INVALID_SEARCH_RESPONSE");
  }
});

test("requires a configured search client and valid request ID factory", async () => {
  assert.throws(() => createApplicationNumberSearchIntegration({ searchApi: {} }),
    e => e.code === "CLIENT_NOT_CONFIGURED");
  const integration = createApplicationNumberSearchIntegration({
    searchApi: { search: async () => sample }, requestIdFactory: () => "bad",
  });
  await assert.rejects(integration.search({ query: "V10419-" }), e => e.code === "INVALID_REQUEST_ID");
});

test("Supabase factory rejects secret keys and missing token provider", () => {
  const base = {
    supabaseUrl: "https://synthetic-project.supabase.co",
    publicKey: "sb_publishable_synthetic",
    getAccessToken: async () => "synthetic-caller-token",
    fetchImpl: async () => new Response(JSON.stringify(sample), {
      status: 200, headers: { "Content-Type": "application/json" },
    }),
    requestIdFactory: () => ids.request1,
  };
  assert.throws(() => createSupabaseApplicationNumberSearchIntegration({ ...base, publicKey: "sb_secret_private" }),
    e => e.code === "CLIENT_NOT_CONFIGURED");
  assert.throws(() => createSupabaseApplicationNumberSearchIntegration({ ...base, getAccessToken: null }),
    e => e.code === "CLIENT_NOT_CONFIGURED");
});

test("adapter source has no browser storage, applicant JSON, fallback or write path", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../supabase/functions/_shared/application-number-search-integration-v10422.mjs", import.meta.url), "utf8");
  for (const forbidden of ["localStorage", "sessionStorage", "applicant_data", "/rest/v1/kv", "setItem(", "removeItem("]) {
    assert.ok(!source.includes(forbidden), "forbidden adapter path: " + forbidden);
  }
  assert.ok(!source.includes("async update(") && !source.includes("async delete(") && !source.includes("async submit("));
});
