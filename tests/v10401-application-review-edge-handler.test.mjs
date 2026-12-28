import test from "node:test";
import assert from "node:assert/strict";
import { createApplicationReviewHandler } from "../supabase/functions/application-review-v10401/handler.mjs";

const ids = {
  request: "a0400000-0000-4000-8000-000000000101",
  application: "a0400000-0000-4000-8000-000000000001",
  tambon: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  fund: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
};
const envValues = {
  APPLICATION_REVIEW_ALLOWED_ORIGINS: "https://preview.example.test",
  SUPABASE_URL: "https://project.example.test",
  SUPABASE_ANON_KEY: "e30.eyJyb2xlIjoiYW5vbiJ9.sig",
};
const review = {
  id: ids.application,
  applicationNo: "V10400-SYNTHETIC-REVIEW",
  status: "submitted",
  tambonId: ids.tambon,
  tambonName: "ตำบลทดสอบ",
  submittedAt: "2026-12-28T00:00:00Z",
  createdAt: "2026-12-28T00:00:00Z",
  updatedAt: "2026-12-28T00:00:00Z",
  applicant: {
    prefix: "นาย",
    firstName: "Synthetic",
    lastName: "Review",
    idLast4: "1234",
    dateOfBirth: "1990-01-02",
    phone: "TEST-PHONE-ONLY",
    address: "Synthetic test address",
    moo: "TEST-MOO",
    tambon: "ตำบลทดสอบ",
    consent: true,
  },
  funds: [{ id: ids.fund, name: "กองทุนทดสอบ" }],
  beneficiaries: [{ position: 1, name: "นาง Synthetic Beneficiary", relationship: "บุตร", age: "22" }],
};
const validData = { ok: true, application: review };
const validBody = { application_id: ids.application, request_id: ids.request };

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
  return new Request("https://edge.example.test/application-review-v10401", {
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

function handler({ data, error, capture, authError, env = envValues } = {}) {
  return createApplicationReviewHandler({
    createClient: clientFactory({ data, error, capture, authError }),
    env: name => env[name] || "",
  });
}

test("uses caller JWT and public key for the canonical audited review RPC", async () => {
  const calls = [];
  const response = await handler({ capture: value => calls.push(value) })(request(validBody));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.application.id, ids.application);
  assert.equal(body.application.applicant.idLast4, "1234");
  assert.equal("idc" in body.application.applicant, false);
  assert.equal("health" in body.application, false);
  assert.equal(calls[0].key, envValues.SUPABASE_ANON_KEY);
  assert.equal(calls[0].options.global.headers.Authorization, "Bearer caller.jwt");
  assert.equal(calls[1].name, "v10400_read_application_review");
  assert.deepEqual(calls[1].args, {
    p_application_id: ids.application,
    p_request_id: ids.request,
    p_purpose: "application_review",
  });
  assert.equal(response.headers.get("Cache-Control"), "no-store, max-age=0");
});

test("rejects unknown request keys and invalid UUIDs before Supabase access", async () => {
  let constructed = false;
  const h = createApplicationReviewHandler({
    createClient: () => { constructed = true; },
    env: name => envValues[name] || "",
  });
  assert.equal((await h(request({ ...validBody, purpose: "anything" }))).status, 400);
  assert.equal((await h(request({ ...validBody, actor_id: "not-accepted" }))).status, 400);
  assert.equal((await h(request({ ...validBody, application_id: "bad-id" }))).status, 400);
  assert.equal(constructed, false);
});

test("rejects oversized and malformed UTF-8 request bodies before client creation", async () => {
  let constructed = false;
  const h = createApplicationReviewHandler({
    createClient: () => { constructed = true; },
    env: name => envValues[name] || "",
  });
  assert.equal((await h(request({ ...validBody, padding: "x".repeat(5000) }))).status, 413);
  const malformed = new Request("https://edge.example.test", {
    method: "POST",
    headers: {
      Authorization: "Bearer caller.jwt",
      "Content-Type": "application/json",
      Origin: "https://preview.example.test",
    },
    body: new Uint8Array([0xc3, 0x28]),
  });
  assert.equal((await h(malformed)).status, 400);
  assert.equal(constructed, false);
});

test("requires approved origin, authentication, and JSON content type", async () => {
  let constructed = false;
  const h = createApplicationReviewHandler({
    createClient: () => { constructed = true; },
    env: name => envValues[name] || "",
  });
  const noAuth = await h(new Request("https://edge.example.test", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://preview.example.test" },
    body: JSON.stringify(validBody),
  }));
  assert.equal(noAuth.status, 401);
  assert.equal((await h(request(validBody, { "Content-Type": "text/plain" }))).status, 415);
  assert.equal((await h(request(validBody, { Origin: "https://untrusted.example.test" }))).status, 403);
  assert.equal(constructed, false);
});

test("fails closed for invalid sessions and secret/service-role key configuration", async () => {
  const badSession = handler({ authError: { message: "expired" } });
  assert.equal((await badSession(request(validBody))).status, 401);
  for (const key of [
    "sb_secret_do_not_use",
    "e30.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.sig",
  ]) {
    const badConfig = handler({ env: { ...envValues, SUPABASE_ANON_KEY: key } });
    assert.equal((await badConfig(request(validBody))).status, 503);
  }
});

test("rejects raw applicant data, full IDs, health, documents, and unexpected fields", async () => {
  const badApplications = [
    { ...review, applicant_data: { idc: "synthetic-full-id" } },
    { ...review, applicant: { ...review.applicant, idc: "synthetic-full-id" } },
    { ...review, applicant: { ...review.applicant, idLast4: "12345" } },
    { ...review, health: { synthetic: true } },
    { ...review, beneficiaries: [{ ...review.beneficiaries[0], phone: "private" }] },
    { ...review, beneficiaries: Array.from({ length: 11 }, (_, i) => ({ position: i + 1, name: "x", relationship: "", age: "" })) },
    { ...review, funds: Array.from({ length: 11 }, () => review.funds[0]) },
  ];
  for (const application of badApplications) {
    const h = handler({ data: { ok: true, application } });
    assert.equal((await h(request(validBody))).status, 502);
  }
});

test("does not disclose database denial or RPC error details", async () => {
  const denied = handler({ data: { ok: false } });
  const response = await denied(request(validBody));
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "Application review access was denied" });
  const failure = handler({ data: null, error: { message: "private database detail" } });
  assert.equal((await failure(request(validBody))).status, 403);
});

test("rejects invalid timestamps, missing applicant fields, and malformed fund entries", async () => {
  const invalid = [
    { ...review, createdAt: "not-a-time" },
    { ...review, applicant: { ...review.applicant, phone: 55 } },
    { ...review, funds: [{ id: "bad", name: "x" }] },
    { ...review, beneficiaries: [{ position: 0, name: "x", relationship: "", age: "" }] },
  ];
  for (const application of invalid) {
    assert.equal((await handler({ data: { ok: true, application } })(request(validBody))).status, 502);
  }
});
