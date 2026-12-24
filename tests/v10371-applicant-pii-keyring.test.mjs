import test from "node:test";
import assert from "node:assert/strict";
import {
  decryptApplicantPiiWithKeyring,
  encryptApplicantPiiWithKeyring,
  isValidApplicantLookupToken,
  rotateApplicantPiiEncryption,
} from "../supabase/functions/_shared/applicant-pii-keyring.mjs";

assert.ok(globalThis.crypto?.subtle, "Node runtime must expose Web Crypto");

const ID = "3700501101568";
const REQUEST_ID = "a3c2d1e0-1234-4234-8234-123456789abc";
const key = byte => Buffer.alloc(32, byte).toString("base64");

const firstKeyring = {
  encryption: { activeVersion: "enc-v1", keys: { "enc-v1": key(0x11) } },
  lookup: { activeVersions: ["lookup-v1"], keys: { "lookup-v1": key(0x22) } },
};

const rotatedKeyring = {
  encryption: {
    activeVersion: "enc-v2",
    keys: { "enc-v1": key(0x11), "enc-v2": key(0x33) },
  },
  lookup: {
    activeVersions: ["lookup-v1", "lookup-v2"],
    keys: { "lookup-v1": key(0x22), "lookup-v2": key(0x44) },
  },
};

test("creates an envelope with one lookup token per active or retiring HMAC key version", async () => {
  const first = await encryptApplicantPiiWithKeyring(ID, REQUEST_ID, firstKeyring);
  const rotated = await encryptApplicantPiiWithKeyring(ID, REQUEST_ID, rotatedKeyring);
  assert.equal(first.encryptionKeyVersion, "enc-v1");
  assert.equal(rotated.encryptionKeyVersion, "enc-v2");
  assert.deepEqual(rotated.lookupTokens.map(x => x.keyVersion), ["lookup-v1", "lookup-v2"]);
  assert.ok(rotated.lookupTokens.every(x => isValidApplicantLookupToken(x.tokenHex)));
  assert.equal(rotated.lookupTokens[0].tokenHex, first.lookupTokens[0].tokenHex);
  assert.notEqual(rotated.lookupTokens[0].tokenHex, rotated.lookupTokens[1].tokenHex);
  const otherRequest = await encryptApplicantPiiWithKeyring(
    ID, "b3c2d1e0-1234-4234-8234-123456789abc", rotatedKeyring,
  );
  assert.equal(otherRequest.lookupTokens[0].tokenHex, rotated.lookupTokens[0].tokenHex);
  assert.ok(!JSON.stringify(rotated).includes(ID));
});

test("decrypts historical ciphertext during overlap and rotates it to the active encryption key", async () => {
  const oldEnvelope = await encryptApplicantPiiWithKeyring(ID, REQUEST_ID, firstKeyring);
  assert.equal(await decryptApplicantPiiWithKeyring(oldEnvelope, REQUEST_ID, rotatedKeyring), ID);

  const newEnvelope = await rotateApplicantPiiEncryption(oldEnvelope, REQUEST_ID, rotatedKeyring);
  assert.equal(newEnvelope.encryptionKeyVersion, "enc-v2");
  assert.equal(await decryptApplicantPiiWithKeyring(newEnvelope, REQUEST_ID, rotatedKeyring), ID);
  assert.notEqual(newEnvelope.ciphertextBase64, oldEnvelope.ciphertextBase64);
});

test("refuses decryption after a historical encryption key is removed", async () => {
  const oldEnvelope = await encryptApplicantPiiWithKeyring(ID, REQUEST_ID, firstKeyring);
  const incomplete = {
    encryption: { activeVersion: "enc-v2", keys: { "enc-v2": key(0x33) } },
    lookup: rotatedKeyring.lookup,
  };
  await assert.rejects(
    () => decryptApplicantPiiWithKeyring(oldEnvelope, REQUEST_ID, incomplete),
    /historical encryption key is unavailable/,
  );
});

test("rejects ciphertext tampering and request-ID substitution", async () => {
  const envelope = await encryptApplicantPiiWithKeyring(ID, REQUEST_ID, firstKeyring);
  const bytes = Buffer.from(envelope.ciphertextBase64, "base64");
  bytes[0] ^= 1;
  await assert.rejects(() => decryptApplicantPiiWithKeyring(
    { ...envelope, ciphertextBase64: bytes.toString("base64") }, REQUEST_ID, firstKeyring,
  ));
  await assert.rejects(() => decryptApplicantPiiWithKeyring(
    envelope, "b3c2d1e0-1234-4234-8234-123456789abc", firstKeyring,
  ));
});

test("fails closed for missing active versions, duplicate versions and reused key material", async () => {
  await assert.rejects(() => encryptApplicantPiiWithKeyring(ID, REQUEST_ID, {
    ...firstKeyring,
    encryption: { activeVersion: "enc-v9", keys: firstKeyring.encryption.keys },
  }), /Active encryption key version/);
  await assert.rejects(() => encryptApplicantPiiWithKeyring(ID, REQUEST_ID, {
    ...firstKeyring,
    lookup: { activeVersions: ["lookup-v1", "lookup-v1"], keys: firstKeyring.lookup.keys },
  }), /unique active lookup/);
  await assert.rejects(() => encryptApplicantPiiWithKeyring(ID, REQUEST_ID, {
    encryption: { activeVersion: "enc-v1", keys: { "enc-v1": key(0x11) } },
    lookup: { activeVersions: ["lookup-v1"], keys: { "lookup-v1": key(0x11) } },
  }), /must all be independent/);
  await assert.rejects(() => encryptApplicantPiiWithKeyring(ID, REQUEST_ID, {
    ...firstKeyring,
    lookup: { activeVersions: ["lookup-v2"], keys: { "lookup-v1": key(0x22) } },
  }), /missing or invalid/);
});

test("lookup-token validator accepts only lowercase SHA-256 hex", () => {
  assert.equal(isValidApplicantLookupToken("a".repeat(64)), true);
  assert.equal(isValidApplicantLookupToken("A".repeat(64)), false);
  assert.equal(isValidApplicantLookupToken("a".repeat(63)), false);
  assert.equal(isValidApplicantLookupToken(null), false);
});
