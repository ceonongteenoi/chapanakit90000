import test from "node:test";
import assert from "node:assert/strict";
import { createApplicantPiiReadHandler } from "../supabase/functions/applicant-pii-read/handler.mjs";

const APP = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const AUDIT_REQUEST = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ENCRYPTION_REQUEST = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const CALLER = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const TOKEN = "synthetic-bearer-token";

function makeResponse(handler, body = {
  application_id: APP, request_id: AUDIT_REQUEST, purpose_code: "application_review",
}, headers = {}) {
  return handler(new Request("https://edge.example.test/applicant-pii-read", {
    method: "POST",
    headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  }));
}

function setup(overrides = {}) {
  const calls = { createClient: 0, getUser: 0, rpc: 0, loadKeyring: 0, decrypt: 0, rpcArgs: null, decryptArgs: null };
  const rpcData = {
    status: "allowed", application_id: APP, audit_request_id: AUDIT_REQUEST,
    encryption_aad_request_id: ENCRYPTION_REQUEST,
    ciphertext_base64: "c3ludGhldGljLWVuY3J5cHRlZC1ieXRlcw==",
    nonce_base64: "AAECAwQFBgcICQoL", encryption_key_version: "enc-v1", last4: "0000",
  };
  const db = {
    auth: { getUser: async token => {
      calls.getUser++;
      assert.equal(token, TOKEN);
      return { data: { user: { id: CALLER } }, error: null };
    } },
    rpc: async (name, args) => {
      calls.rpc++;
      calls.rpcArgs = { name, args };
      return { data: overrides.rpcData ?? rpcData, error: overrides.rpcError ?? null };
    },
  };
  const envValues = {
    APPLICANT_PII_READ_ALLOWED_ORIGINS: "https://app.example.test",
    SUPABASE_URL: "https://project.example.test",
    SUPABASE_ANON_KEY: "public-anon-key",
  };
  const handler = createApplicantPiiReadHandler({
    createClient: (...args) => {
      calls.createClient++;
      calls.clientArgs = args;
      return db;
    },
    env: name => envValues[name],
    loadKeyring: async () => {
      calls.loadKeyring++;
      return { encryption: { activeVersion: "enc-v1" }, lookup: { activeVersions: ["lookup-v1"] } };
    },
    decrypt: async (envelope, requestId, keyring) => {
      calls.decrypt++;
      calls.decryptArgs = { envelope, requestId, keyring };
      return "synthetic-decrypted-value";
    },
    ...overrides.deps,
  });
  return { handler, calls, rpcData, envValues };
}

test("authenticates caller, audits via caller-JWT RPC, then decrypts with submission AAD request ID", async () => {
  const { handler, calls } = setup();
  const response = await makeResponse(handler, undefined, { Origin: "https://app.example.test" });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.applicant_national_id, "synthetic-decrypted-value");
  assert.equal(body.audit_request_id, AUDIT_REQUEST);
  assert.equal(calls.createClient, 1);
  assert.equal(calls.getUser, 1);
  assert.equal(calls.rpc, 1);
  assert.equal(calls.rpcArgs.name, "v10383_read_encrypted_applicant_pii");
  assert.deepEqual(calls.rpcArgs.args, {
    p_application_id: APP, p_request_id: AUDIT_REQUEST, p_purpose_code: "application_review",
  });
  assert.equal(calls.loadKeyring, 1);
  assert.equal(calls.decrypt, 1);
  assert.equal(calls.decryptArgs.requestId, ENCRYPTION_REQUEST);
  assert.equal(calls.clientArgs[2].global.headers.Authorization, "Bearer " + TOKEN);
  assert.equal(response.headers.get("cache-control"), "no-store, max-age=0");
});

test("does not call Supabase or load keys without a bearer token", async () => {
  const { handler, calls } = setup();
  const response = await handler(new Request("https://edge.example.test", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ application_id: APP, request_id: AUDIT_REQUEST, purpose_code: "application_review" }),
  }));
  assert.equal(response.status, 401);
  assert.equal(calls.createClient, 0);
  assert.equal(calls.loadKeyring, 0);
  assert.equal(calls.decrypt, 0);
});

test("denied RPC never loads keyring or decrypts", async () => {
  const { handler, calls } = setup({ rpcData: { status: "denied", reason: "role_not_permitted" } });
  const response = await makeResponse(handler);
  assert.equal(response.status, 403);
  assert.equal(calls.rpc, 1);
  assert.equal(calls.loadKeyring, 0);
  assert.equal(calls.decrypt, 0);
});

test("rejects a mismatched application envelope before key access", async () => {
  const { handler, calls, rpcData } = setup({ rpcData: {
    ...setup().rpcData, application_id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
  } });
  const response = await makeResponse(handler);
  assert.equal(response.status, 503);
  assert.equal(calls.loadKeyring, 0);
  assert.equal(calls.decrypt, 0);
});

test("rejects missing encryption AAD request ID before key access", async () => {
  const { handler, calls } = setup({ rpcData: {
    status: "allowed", application_id: APP, audit_request_id: AUDIT_REQUEST,
    ciphertext_base64: "c3ludGhldGljLWVuY3J5cHRlZC1ieXRlcw==",
    nonce_base64: "AAECAwQFBgcICQoL", encryption_key_version: "enc-v1", last4: "0000",
  } });
  const response = await makeResponse(handler);
  assert.equal(response.status, 503);
  assert.equal(calls.loadKeyring, 0);
  assert.equal(calls.decrypt, 0);
});

test("rejects unapproved origin and unknown request fields", async () => {
  const { handler, calls } = setup();
  const originResponse = await makeResponse(handler, undefined, { Origin: "https://evil.example.test" });
  assert.equal(originResponse.status, 403);
  const extraResponse = await makeResponse(handler, {
    application_id: APP, request_id: AUDIT_REQUEST, purpose_code: "application_review", reveal_all: true,
  });
  assert.equal(extraResponse.status, 400);
  assert.equal(calls.createClient, 0);
});

test("maps not-found and request replay conflict without loading keys", async () => {
  const notFound = setup({ rpcData: { status: "not_found" } });
  assert.equal((await makeResponse(notFound.handler)).status, 404);
  assert.equal(notFound.calls.loadKeyring, 0);
  const conflict = setup({ rpcData: { status: "request_conflict" } });
  assert.equal((await makeResponse(conflict.handler)).status, 409);
  assert.equal(conflict.calls.loadKeyring, 0);
});
