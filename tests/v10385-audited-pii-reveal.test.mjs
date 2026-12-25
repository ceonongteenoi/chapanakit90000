import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { encryptApplicantPiiWithKeyring } from "../supabase/functions/_shared/applicant-pii-keyring.mjs";
import { revealApplicantPiiAfterAuthorization } from "../supabase/functions/_shared/audited-applicant-pii-reveal.mjs";

globalThis.crypto ??= webcrypto;

const applicationId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const requestId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const encryptionAadRequestId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const syntheticId = "123456789012" + (() => {
  const digits = "123456789012";
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(digits[i]) * (13 - i);
  return String((11 - (sum % 11)) % 10);
})();

function base64(byte) {
  return btoa(String.fromCharCode(...new Uint8Array(32).fill(byte)));
}
const keyring = {
  encryption: { activeVersion: "enc-v1", keys: { "enc-v1": base64(1) } },
  lookup: { activeVersions: ["lookup-v1"], keys: { "lookup-v1": base64(2) } },
};

async function allowedAuthorization() {
  const envelope = await encryptApplicantPiiWithKeyring(syntheticId, encryptionAadRequestId, keyring);
  return {
    status: "allowed",
    application_id: applicationId,
    audit_request_id: requestId,
    encryption_aad_request_id: encryptionAadRequestId,
    ciphertext_base64: envelope.ciphertextBase64,
    nonce_base64: envelope.nonceBase64,
    encryption_key_version: envelope.encryptionKeyVersion,
    last4: envelope.last4,
  };
}

test("decrypts only after the caller-JWT authorization callback returns an audited allow", async () => {
  let calls = 0;
  const result = await revealApplicantPiiAfterAuthorization({
    applicationId, requestId, purposeCode: "application_review", keyring,
    authorizeRead: async () => { calls++; return allowedAuthorization(); },
  });
  assert.equal(calls, 1);
  assert.equal(result.nationalId, syntheticId);
  assert.equal(result.last4, syntheticId.slice(-4));
  assert.equal(result.auditRequestId, requestId);
});

test("denied authorization is rejected before keyring/decryption is consulted", async () => {
  let calls = 0;
  await assert.rejects(() => revealApplicantPiiAfterAuthorization({
    applicationId, requestId, purposeCode: "application_review", keyring: null,
    authorizeRead: async () => { calls++; return { status: "denied" }; },
  }), /not authorized/);
  assert.equal(calls, 1);
});

test("rejects a response without the original encryption AAD request ID", async () => {
  const response = await allowedAuthorization();
  delete response.encryption_aad_request_id;
  await assert.rejects(() => revealApplicantPiiAfterAuthorization({
    applicationId, requestId, purposeCode: "application_review", keyring,
    authorizeRead: async () => response,
  }), /Invalid encryption AAD request ID/);
});

test("rejects a response for another application or request", async () => {
  const response = await allowedAuthorization();
  response.application_id = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  await assert.rejects(() => revealApplicantPiiAfterAuthorization({
    applicationId, requestId, purposeCode: "application_review", keyring,
    authorizeRead: async () => response,
  }), /does not match/);
});

test("rejects invalid purpose before invoking authorization", async () => {
  let calls = 0;
  await assert.rejects(() => revealApplicantPiiAfterAuthorization({
    applicationId, requestId, purposeCode: "unspecified", keyring,
    authorizeRead: async () => { calls++; return allowedAuthorization(); },
  }), /Invalid PII reveal purpose/);
  assert.equal(calls, 0);
});

test("fails closed when the historical encryption key is unavailable", async () => {
  const response = await allowedAuthorization();
  await assert.rejects(() => revealApplicantPiiAfterAuthorization({
    applicationId, requestId, purposeCode: "application_review",
    keyring: { encryption: { activeVersion: "enc-v2", keys: { "enc-v2": base64(3) } },
      lookup: { activeVersions: ["lookup-v1"], keys: { "lookup-v1": base64(2) } } },
    authorizeRead: async () => response,
  }), /historical encryption key is unavailable/);
});
