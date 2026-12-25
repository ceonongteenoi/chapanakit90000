import test from "node:test";
import assert from "node:assert/strict";
import { signSubmissionEnvelope } from "../supabase/functions/_shared/application-submit-envelope.mjs";

const signingKeyBase64 = "WlpaWlpaWlpaWlpaWlpaWlpaWlpaWlpaWlpaWlpaWlo=";
const canonicalPayload = '{"actorId":"11111111-1111-4111-8111-111111111111","applicantData":{"consent":true,"first":"Synthetic","last":"Applicant","readAck":true},"applicantPii":{"ciphertextBase64":"c3ludGhldGljLWNpcGhlcnRleHQtYW5kLXRhZw==","encryptionKeyVersion":"enc-v1","last4":"0000","nonceBase64":"AAECAwQFBgcICQoL"},"expiresAt":1800000120,"fundIds":["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"],"issuedAt":1800000000,"lookupTokens":[{"keyVersion":"lookup-v1","tokenHex":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}],"protocol":"chapanakit.application-submit.v1","requestId":"22222222-2222-4222-8222-222222222222","signingKeyVersion":"sign-v1","tambonId":"33333333-3333-4333-8333-333333333333"}';

const payload = {
  actorId: "11111111-1111-4111-8111-111111111111",
  applicantData: { consent: true, first: "Synthetic", last: "Applicant", readAck: true },
  applicantPii: {
    ciphertextBase64: "c3ludGhldGljLWNpcGhlcnRleHQtYW5kLXRhZw==",
    encryptionKeyVersion: "enc-v1",
    last4: "0000",
    nonceBase64: "AAECAwQFBgcICQoL",
  },
  expiresAt: 1800000120,
  fundIds: ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"],
  issuedAt: 1800000000,
  lookupTokens: [{
    keyVersion: "lookup-v1",
    tokenHex: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  }],
  protocol: "chapanakit.application-submit.v1",
  requestId: "22222222-2222-4222-8222-222222222222",
  signingKeyVersion: "sign-v1",
  tambonId: "33333333-3333-4333-8333-333333333333",
};

test("JavaScript signer matches the PostgreSQL fixture's exact canonical payload and HMAC", async () => {
  const signed = await signSubmissionEnvelope(payload, signingKeyBase64, 1800000000);
  assert.equal(signed.canonicalPayload, canonicalPayload);
  assert.equal(signed.signatureHex, "fee5448c11b9bc1605d2cfd33f867f6069ca1eef63f6efaf268143256633f90a");
});

test("a payload change produces a different SQL-verifiable signature", async () => {
  const changed = { ...payload, applicantData: { ...payload.applicantData, last: "Different" } };
  const signed = await signSubmissionEnvelope(changed, signingKeyBase64, 1800000000);
  assert.notEqual(signed.signatureHex, "fee5448c11b9bc1605d2cfd33f867f6069ca1eef63f6efaf268143256633f90a");
  assert.equal(signed.signatureHex, "e7446e7641e2e411a6363e732d86594be6a7d81f302d65262c55940097e5775b");
});
