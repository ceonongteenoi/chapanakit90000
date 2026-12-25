import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { encryptApplicantPiiWithKeyring } from "../supabase/functions/_shared/applicant-pii-keyring.mjs";
import { createApplicantPiiReadHandler } from "../supabase/functions/_shared/applicant-pii-read-handler.mjs";

globalThis.crypto ??= webcrypto;
const applicationId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const auditRequestId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const originalRequestId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const syntheticId = "123456789012" + (() => {
  const digits = "123456789012";
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(digits[i]) * (13 - i);
  return String((11 - (sum % 11)) % 10);
})();
const b64 = n => btoa(String.fromCharCode(...new Uint8Array(32).fill(n)));
const keyring = {
  encryption: { activeVersion: "enc-v1", keys: { "enc-v1": b64(1) } },
  lookup: { activeVersions: ["lookup-v1"], keys: { "lookup-v1": b64(2) } },
};
const envValues = {
  APPROVED_WEB_ORIGINS: "https://preview.example.test",
  SUPABASE_URL: "https://project.example.test",
  SUPABASE_ANON_KEY: "public-anon-key",
  APPLICANT_PII_KEYRING_JSON: JSON.stringify(keyring),
};
function makeClient({ rpcData, rpcError, authError, capture }) {
  return (url, key, options) => {
    capture?.({ url, key, options });
    return {
      auth: { getUser: async token => authError
        ? { data: null, error: authError }
        : { data: { user: { id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd" } }, error: null } },
      rpc: async (name, args) => {
        capture?.({ name, args });
        return { data: rpcData, error: rpcError || null };
      },
    };
  };
}
async function allowedRpcData() {
  const envelope = await encryptApplicantPiiWithKeyring(syntheticId, originalRequestId, keyring);
  return {
    status: "allowed",
    application_id: applicationId,
    audit_request_id: auditRequestId,
    encryption_aad_request_id: originalRequestId,
    ciphertext_base64: envelope.ciphertextBase64,
    nonce_base64: envelope.nonceBase64,
    encryption_key_version: envelope.encryptionKeyVersion,
    last4: envelope.last4,
  };
}
function request(body, headers = {}) {
  return new Request("https://edge.example.test/application-pii-read", {
    method: "POST",
    headers: { Authorization: "Bearer caller.jwt", "Content-Type": "application/json",
      Origin: "https://preview.example.test", ...headers },
    body: JSON.stringify(body),
  });
}
const body = { application_id: applicationId, request_id: auditRequestId, purpose_code: "application_review" };

test("uses caller JWT + anon key, calls audited RPC, and returns no-store decrypted result", async () => {
  const calls = [];
  const handler = createApplicantPiiReadHandler({
    createClient: makeClient({ rpcData: await allowedRpcData(), capture: x => calls.push(x) }),
    env: name => envValues[name] || "",
  });
  const response = await handler(request(body));
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.result.national_id, syntheticId);
  assert.equal(data.result.audit_request_id, auditRequestId);
  assert.equal(response.headers.get("Cache-Control"), "no-store, max-age=0");
  assert.equal(calls[0].key, "public-anon-key");
  assert.equal(calls[0].options.global.headers.Authorization, "Bearer caller.jwt");
  assert.equal(calls[1].name, "v10383_read_encrypted_applicant_pii");
});

test("rejects missing authentication before constructing a database client", async () => {
  let constructed = false;
  const handler = createApplicantPiiReadHandler({
    createClient: () => { constructed = true; return makeClient({})(); },
    env: name => envValues[name] || "",
  });
  const response = await handler(new Request("https://edge.example.test", {
    method: "POST", headers: { Origin: "https://preview.example.test" }, body: JSON.stringify(body),
  }));
  assert.equal(response.status, 401);
  assert.equal(constructed, false);
});

test("rejects unapproved browser origins", async () => {
  const handler = createApplicantPiiReadHandler({
    createClient: makeClient({ rpcData: await allowedRpcData() }),
    env: name => envValues[name] || "",
  });
  const response = await handler(request(body, { Origin: "https://evil.example.test" }));
  assert.equal(response.status, 403);
});

test("fails closed if server keyring is not configured", async () => {
  const handler = createApplicantPiiReadHandler({
    createClient: makeClient({ rpcData: await allowedRpcData() }),
    env: name => name === "APPLICANT_PII_KEYRING_JSON" ? "" : envValues[name] || "",
  });
  const response = await handler(request(body));
  assert.equal(response.status, 503);
});

test("rejects invalid request fields before Supabase access", async () => {
  let constructed = false;
  const handler = createApplicantPiiReadHandler({
    createClient: () => { constructed = true; },
    env: name => envValues[name] || "",
  });
  const response = await handler(request({ ...body, extra: "not-allowed" }));
  assert.equal(response.status, 400);
  assert.equal(constructed, false);
});

test("does not return plaintext when audited RPC denies access", async () => {
  const handler = createApplicantPiiReadHandler({
    createClient: makeClient({ rpcData: { status: "denied" } }),
    env: name => envValues[name] || "",
  });
  const response = await handler(request(body));
  assert.equal(response.status, 403);
  assert.equal((await response.json()).result, undefined);
});

test("does not return plaintext when Supabase reports RPC error", async () => {
  const handler = createApplicantPiiReadHandler({
    createClient: makeClient({ rpcData: null, rpcError: { code: "42501" } }),
    env: name => envValues[name] || "",
  });
  const response = await handler(request(body));
  assert.equal(response.status, 403);
});


test("rejects oversized bodies while streaming before constructing Supabase client", async () => {
  let constructed = false;
  const handler = createApplicantPiiReadHandler({
    createClient: () => { constructed = true; },
    env: name => envValues[name] || "",
  });
  const response = await handler(request({ ...body, padding: "x".repeat(5000) }));
  assert.equal(response.status, 413);
  assert.equal(constructed, false);
});

test("requires JSON content type before constructing Supabase client", async () => {
  let constructed = false;
  const handler = createApplicantPiiReadHandler({
    createClient: () => { constructed = true; },
    env: name => envValues[name] || "",
  });
  const response = await handler(request(body, { "Content-Type": "text/plain" }));
  assert.equal(response.status, 415);
  assert.equal(constructed, false);
});

test("rejects malformed UTF-8 before constructing Supabase client", async () => {
  let constructed = false;
  const handler = createApplicantPiiReadHandler({
    createClient: () => { constructed = true; },
    env: name => envValues[name] || "",
  });
  const malformed = new Request("https://edge.example.test/application-pii-read", {
    method: "POST",
    headers: {
      Authorization: "Bearer caller.jwt",
      "Content-Type": "application/json",
      Origin: "https://preview.example.test",
    },
    body: new Uint8Array([0xc3, 0x28]),
  });
  const response = await handler(malformed);
  assert.equal(response.status, 400);
  assert.equal(constructed, false);
});
