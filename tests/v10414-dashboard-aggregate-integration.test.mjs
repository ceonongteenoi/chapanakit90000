import test from "node:test";
import assert from "node:assert/strict";
import {
  DashboardAggregateIntegrationError,
  createDashboardAggregateIntegration,
  createSupabaseDashboardAggregateIntegration,
} from "../supabase/functions/_shared/dashboard-aggregate-integration-v10414.mjs";

const ids = {
  request1: "a0414000-0000-4000-8000-000000000001",
  request2: "a0414000-0000-4000-8000-000000000002",
  tambon: "a0414000-0000-4000-8000-000000000010",
};
const sample = {
  monthStart: "2027-01-01", timezone: "Asia/Bangkok",
  totalCount: 20, monthlyCount: 4, submittedCount: 5, underReviewCount: 3,
  approvedCount: 8, rejectedCount: 1, cancelledCount: 1, draftCount: 2,
  unassignedCount: 0,
  byTambon: [{
    tambonId: ids.tambon, tambonName: "ตำบลทดสอบ", totalCount: 20,
    submittedCount: 5, underReviewCount: 3, approvedCount: 8,
    rejectedCount: 1, cancelledCount: 1, draftCount: 2,
  }],
};
function fixture({ result = sample } = {}) {
  const calls = [];
  const requestIds = [ids.request1, ids.request2];
  const integration = createDashboardAggregateIntegration({
    aggregateApi: { read: async args => { calls.push(args); return result; } },
    requestIdFactory: () => requestIds.shift(),
  });
  return { integration, calls };
}

test("maps audited aggregate DTO to an immutable dashboard model", async () => {
  const { integration, calls } = fixture();
  const result = await integration.read({ month: "2027-01-01" });
  assert.deepEqual(calls[0], {
    requestId: ids.request1, month: "2027-01-01", timezone: "Asia/Bangkok", tambonFilter: null,
  });
  assert.equal(result.totalCount, 20);
  assert.equal(result.monthlyCount, 4);
  assert.equal(result.byTambon[0].tambonName, "ตำบลทดสอบ");
  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.byTambon), true);
  assert.equal(Object.isFrozen(result.byTambon[0]), true);
});

test("creates a new audit request ID for every operation and does not cache", async () => {
  const { integration, calls } = fixture();
  await integration.read({ month: "2027-01-01" });
  await integration.read({ month: "2027-01-01", tambonFilter: ids.tambon });
  assert.equal(calls[0].requestId, ids.request1);
  assert.equal(calls[1].requestId, ids.request2);
  assert.equal(calls.length, 2);
  await assert.rejects(integration.read({ month: "2027-01-01" }), e => e.code === "INVALID_REQUEST_ID");
});

test("rejects malformed month, timezone and tambon filter before API invocation", async () => {
  let calls = 0;
  const integration = createDashboardAggregateIntegration({
    aggregateApi: { read: async () => { calls++; return sample; } },
    requestIdFactory: () => ids.request1,
  });
  for (const input of [
    { month: "2027-01-02" }, { month: "2027-13-01" }, { month: "1999-12-01" },
    { month: "2027-01-01", timezone: "" }, { month: "2027-01-01", timezone: "x".repeat(65) },
    { month: "2027-01-01", tambonFilter: "bad" },
  ]) {
    await assert.rejects(integration.read(input), e =>
      e instanceof DashboardAggregateIntegrationError && e.code === "INVALID_REQUEST");
  }
  assert.equal(calls, 0);
});

test("rejects mismatched month/timezone, invalid counters and duplicate tambon rows", async () => {
  const invalidResults = [
    { ...sample, monthStart: "2026-12-01" },
    { ...sample, timezone: "UTC" },
    { ...sample, totalCount: -1 },
    { ...sample, monthlyCount: 1.5 },
    { ...sample, byTambon: [sample.byTambon[0], sample.byTambon[0]] },
    { ...sample, byTambon: [{ ...sample.byTambon[0], tambonId: "bad" }] },
    { ...sample, byTambon: [{ ...sample.byTambon[0], applicantName: "private" }] },
  ];
  for (const result of invalidResults) {
    const { integration } = fixture({ result });
    await assert.rejects(integration.read({ month: "2027-01-01" }),
      e => e instanceof DashboardAggregateIntegrationError && e.code === "INVALID_AGGREGATE_RESPONSE");
  }
});

test("requires an aggregate client and valid request ID provider", async () => {
  assert.throws(() => createDashboardAggregateIntegration({ aggregateApi: {} }), e => e.code === "CLIENT_NOT_CONFIGURED");
  const integration = createDashboardAggregateIntegration({
    aggregateApi: { read: async () => sample }, requestIdFactory: () => "bad",
  });
  await assert.rejects(integration.read({ month: "2027-01-01" }), e => e.code === "INVALID_REQUEST_ID");
});

test("Supabase factory requires public client configuration and caller token provider", () => {
  const base = {
    supabaseUrl: "https://synthetic-project.supabase.co",
    publicKey: "sb_publishable_synthetic",
    getAccessToken: async () => "synthetic-caller-token",
    fetchImpl: async () => new Response(JSON.stringify(sample), {
      status: 200, headers: { "Content-Type": "application/json" },
    }),
    requestIdFactory: () => ids.request1,
  };
  assert.throws(() => createSupabaseDashboardAggregateIntegration({ ...base, publicKey: "sb_secret_private" }),
    e => e.code === "CLIENT_NOT_CONFIGURED");
  assert.throws(() => createSupabaseDashboardAggregateIntegration({ ...base, getAccessToken: null }),
    e => e.code === "CLIENT_NOT_CONFIGURED");
});

test("adapter source has no browser storage, applicant data, fallback or write path", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../supabase/functions/_shared/dashboard-aggregate-integration-v10414.mjs", import.meta.url), "utf8");
  for (const forbidden of ["localStorage", "sessionStorage", "applicant_data", "/rest/v1/kv", "setItem(", "removeItem("]) {
    assert.ok(!source.includes(forbidden), "forbidden adapter path: " + forbidden);
  }
  assert.ok(!source.includes("async write(") && !source.includes("async update(") &&
    !source.includes("async delete(") && !source.includes("async submit("));
});
