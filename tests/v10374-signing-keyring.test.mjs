import test from "node:test";
import assert from "node:assert/strict";
import {
  signWithSigningKeyring,
  verifyWithSigningKeyring,
  validateSigningKeyring,
} from "../supabase/functions/_shared/signing-keyring.mjs";

const now = 1_800_000_000;
const b64 = byte => Buffer.alloc(32, byte).toString("base64");
const payload = () => ({
  protocol: "chapanakit.application-submit.v1",
  actorId: "11111111-1111-4111-8111-111111111111",
  requestId: "22222222-2222-4222-8222-222222222222",
  issuedAt: now - 5,
  expiresAt: now + 120,
  tambonId: "33333333-3333-4333-8333-333333333333",
  fundIds: ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"],
  applicantData: { first: "Synthetic", consent: true, readAck: true },
  applicantPii: {
    ciphertextBase64: "AAECAwQFBgcICQoLDA0ODw==",
    nonceBase64: "AAECAwQFBgcICQoL",
    encryptionKeyVersion: "enc-v1",
    last4: "1568",
  },
  lookupTokens: [{ keyVersion: "lookup-v1", tokenHex: "a".repeat(64) }],
});

test("new active signing key signs and verifies", async () => {
  const ring = { activeVersion: "sign-v2", keys: { "sign-v2": b64(2) } };
  const signed = await signWithSigningKeyring(payload(), ring, now);
  assert.equal(signed.signingKeyVersion, "sign-v2");
  assert.equal(JSON.parse(signed.canonicalPayload).signingKeyVersion, "sign-v2");
  assert.equal(await verifyWithSigningKeyring(signed.canonicalPayload, signed.signatureHex, ring, now), true);
});

test("retiring key remains verifiable during explicit overlap", async () => {
  const oldRing = { activeVersion: "sign-v1", keys: { "sign-v1": b64(1) } };
  const signed = await signWithSigningKeyring(payload(), oldRing, now);
  const overlapRing = {
    activeVersion: "sign-v2",
    keys: { "sign-v2": b64(2), "sign-v1": b64(1) },
  };
  assert.equal(await verifyWithSigningKeyring(signed.canonicalPayload, signed.signatureHex, overlapRing, now), true);
  const newSignature = await signWithSigningKeyring(payload(), overlapRing, now);
  assert.equal(newSignature.signingKeyVersion, "sign-v2");
});

test("removed retiring key and unknown versions fail closed", async () => {
  const oldRing = { activeVersion: "sign-v1", keys: { "sign-v1": b64(1) } };
  const signed = await signWithSigningKeyring(payload(), oldRing, now);
  const rotatedRing = { activeVersion: "sign-v2", keys: { "sign-v2": b64(2) } };
  assert.equal(await verifyWithSigningKeyring(signed.canonicalPayload, signed.signatureHex, rotatedRing, now), false);

  const unknown = JSON.parse(signed.canonicalPayload);
  unknown.signingKeyVersion = "sign-v9";
  assert.equal(await verifyWithSigningKeyring(JSON.stringify(unknown), signed.signatureHex, rotatedRing, now), false);
});

test("retiring signatures expire at the envelope expiry even while old key is retained", async () => {
  const ring = { activeVersion: "sign-v1", keys: { "sign-v1": b64(1) } };
  const signed = await signWithSigningKeyring(payload(), ring, now);
  assert.equal(await verifyWithSigningKeyring(signed.canonicalPayload, signed.signatureHex, ring, now + 121), false);
});

test("rejects missing active key, malformed material, duplicate key reuse and oversized rings", () => {
  assert.throws(() => validateSigningKeyring({ activeVersion: "v2", keys: { v1: b64(1) } }), /missing/);
  assert.throws(() => validateSigningKeyring({ activeVersion: "v1", keys: { v1: "not-base64" } }), /base64/);
  assert.throws(() => validateSigningKeyring({
    activeVersion: "v2", keys: { v1: b64(1), v2: b64(1) },
  }), /must not be reused/);
  assert.throws(() => validateSigningKeyring({
    activeVersion: "v1", keys: { v1: b64(1), v2: b64(2), v3: b64(3), v4: b64(4), v5: b64(5), v6: b64(6) },
  }), /one to 5/);
});

test("rejects noncanonical bytes and tampered signatures", async () => {
  const ring = { activeVersion: "sign-v1", keys: { "sign-v1": b64(1) } };
  const signed = await signWithSigningKeyring(payload(), ring, now);
  assert.equal(await verifyWithSigningKeyring(" " + signed.canonicalPayload, signed.signatureHex, ring, now), false);
  const changed = (signed.signatureHex[0] === "0" ? "1" : "0") + signed.signatureHex.slice(1);
  assert.equal(await verifyWithSigningKeyring(signed.canonicalPayload, changed, ring, now), false);
});
