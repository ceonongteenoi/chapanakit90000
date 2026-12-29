import test from "node:test";
import assert from "node:assert/strict";
import { ApplicationReadIntegrationError, createApplicationReadIntegration, createSupabaseApplicationReadIntegration } from "../supabase/functions/_shared/application-read-integration.mjs";

const ids = {
  request1: "a0500000-0000-4000-8000-000000000101",
  request2: "a0500000-0000-4000-8000-000000000102",
  application: "a0500000-0000-4000-8000-000000000001",
  tambon: "a0500000-0000-4000-8000-000000000002",
  fund: "a0500000-0000-4000-8000-000000000003",
};
const listResult = { applications: [{
  id: ids.application, applicationNo: "V10405-SYNTHETIC", status: "submitted", tambonId: ids.tambon,
  submittedAt: "2026-12-29T00:00:00Z", createdAt: "2026-12-29T00:00:00Z", updatedAt: "2026-12-29T00:00:00Z",
  applicantName: "Synthetic Applicant", funds: [{ id: ids.fund, name: "กองทุนทดสอบ" }],
}], totalCount: 1, limit: 25, offset: 0 };
const reviewResult = { application: {
  id: ids.application, applicationNo: "V10405-SYNTHETIC", status: "submitted", tambonId: ids.tambon, tambonName: "ตำบลทดสอบ",
  submittedAt: "2026-12-29T00:00:00Z", createdAt: "2026-12-29T00:00:00Z", updatedAt: "2026-12-29T00:00:00Z",
  applicant: { prefix: "นาย", firstName: "Synthetic", lastName: "Applicant", idLast4: "1234", dateOfBirth: "1990-01-02",
    phone: "TEST-PHONE-ONLY", address: "Synthetic test address", moo: "TEST-MOO", tambon: "ตำบลทดสอบ", consent: true },
  funds: [{ id: ids.fund, name: "กองทุนทดสอบ" }],
  beneficiaries: [{ position: 1, name: "Synthetic Beneficiary", relationship: "บุตร", age: "22" }],
}};
function fixture() {
  const calls = { list: [], review: [] };
  const requestIds = [ids.request1, ids.request2];
  const integration = createApplicationReadIntegration({
    listApi: { list: async args => { calls.list.push(args); return listResult; } },
    reviewApi: { review: async args => { calls.review.push(args); return reviewResult; } },
    requestIdFactory: () => requestIds.shift(),
  });
  return { integration, calls };
}

test("maps the audited list DTO to a minimal immutable UI model", async () => {
  const { integration, calls } = fixture();
  const result = await integration.list({ statusFilter: "submitted", limit: 25 });
  assert.deepEqual(calls.list[0], { requestId: ids.request1, tambonFilter: null, statusFilter: "submitted", limit: 25, offset: 0 });
  assert.equal(result.applications[0].applicantName, "Synthetic Applicant");
  assert.equal(result.applications[0].funds[0].id, ids.fund);
  assert.equal("applicant_data" in result.applications[0], false);
  assert.equal("idc" in result.applications[0], false);
  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.applications), true);
});

test("detail review uses an audit request id and only exposes approved DTO fields", async () => {
  const { integration, calls } = fixture();
  const result = await integration.review(ids.application);
  assert.deepEqual(calls.review[0], { applicationId: ids.application, requestId: ids.request1 });
  assert.equal(result.applicant.idLast4, "1234");
  assert.equal(result.beneficiaries[0].relationship, "บุตร");
  for (const forbidden of ["idc", "applicant_data", "health", "card", "documents", "signature", "ocr"]) {
    assert.equal(forbidden in result, false, forbidden);
    assert.equal(forbidden in result.applicant, false, forbidden);
  }
  assert.equal(Object.isFrozen(result.applicant), true);
  assert.equal(Object.isFrozen(result.beneficiaries), true);
});

test("each operation receives a distinct request id and does not cache responses", async () => {
  const { integration, calls } = fixture();
  await integration.list();
  await integration.review(ids.application);
  assert.equal(calls.list[0].requestId, ids.request1);
  assert.equal(calls.review[0].requestId, ids.request2);
  await assert.rejects(integration.list(), e => e.code === "INVALID_REQUEST_ID");
});

test("rejects invalid application ids before invoking the review client", async () => {
  let calls = 0;
  const integration = createApplicationReadIntegration({
    listApi: { list: async () => listResult },
    reviewApi: { review: async () => { calls++; return reviewResult; } },
    requestIdFactory: () => ids.request1,
  });
  await assert.rejects(integration.review("not-a-uuid"), e => e instanceof ApplicationReadIntegrationError && e.code === "INVALID_APPLICATION_ID");
  assert.equal(calls, 0);
});

test("requires both audited clients and rejects invalid request IDs at call time", async () => {
  assert.throws(() => createApplicationReadIntegration({ listApi: {}, reviewApi: {} }), e => e.code === "CLIENT_NOT_CONFIGURED");
  const integration = createApplicationReadIntegration({
    listApi: { list: async () => listResult }, reviewApi: { review: async () => reviewResult },
    requestIdFactory: () => "bad",
  });
  await assert.rejects(integration.list(), e => e instanceof ApplicationReadIntegrationError && e.code === "INVALID_REQUEST_ID");
});

test("Supabase factory rejects secret keys and requires a caller token provider", () => {
  const base = { supabaseUrl: "https://project.example.test", publicKey: "sb_publishable_test_public_key",
    getAccessToken: async () => "caller.jwt.token", fetchImpl: async () => new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } }),
    requestIdFactory: () => ids.request1 };
  assert.throws(() => createSupabaseApplicationReadIntegration({ ...base, publicKey: "sb_secret_do_not_use" }), /CLIENT_NOT_CONFIGURED/);
  assert.throws(() => createSupabaseApplicationReadIntegration({ ...base, getAccessToken: null }), /CLIENT_NOT_CONFIGURED/);
});

test("integration source has no browser storage, raw JSON fallback, or mutation surface", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../supabase/functions/_shared/application-read-integration.mjs", import.meta.url), "utf8");
  const executableSource = source.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
  assert.doesNotMatch(executableSource, /localStorage|sessionStorage|applicant_data|\/rest\/v1\/kv|\.setItem\(|\.removeItem\(/);
  assert.doesNotMatch(source, /async\s+(?:approve|update|delete|submit|write)\s*\(/i);
});
