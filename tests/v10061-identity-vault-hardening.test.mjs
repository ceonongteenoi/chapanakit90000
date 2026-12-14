import test from "node:test";
import assert from "node:assert/strict";
import {
  decryptIdentityPayload,
  encryptIdentityPayload,
  IDENTITY_VAULT_ENVELOPE,
} from "../src/applications/identity-vault-crypto.mjs";

const key = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff";
const wrongKey = "ffeeddccbbaa99887766554433221100ffeeddccbbaa99887766554433221100";
const privatePayload = {
  applicantId: "1234567890123",
  beneficiaries: [
    { index: 0, nationalId: "9876543210987" },
    { index: 1, nationalId: null },
  ],
};

test("V100.61 encrypts and decrypts applicant and beneficiary identity data", async () => {
  const envelope = await encryptIdentityPayload({
    identityPayload: privatePayload,
    encryptionKeyHex: key,
    keyVersion: 3,
  });
  assert.equal(envelope.format, IDENTITY_VAULT_ENVELOPE.format);
  assert.equal(envelope.algorithm, "AES-256-GCM");
  assert.equal(envelope.keyVersion, 3);
  assert.match(envelope.nonceHex, /^[a-f0-9]{24}$/);
  assert.notEqual(envelope.ciphertextHex, "");
  assert.equal(JSON.stringify(envelope).includes("1234567890123"), false);
  assert.equal(JSON.stringify(envelope).includes("9876543210987"), false);

  const decoded = await decryptIdentityPayload({ envelope, encryptionKeyHex: key });
  assert.deepEqual(decoded, privatePayload);
});

test("V100.61 uses a fresh nonce for each encryption", async () => {
  const args = { identityPayload: privatePayload, encryptionKeyHex: key, keyVersion: 3 };
  const first = await encryptIdentityPayload(args);
  const second = await encryptIdentityPayload(args);
  assert.notEqual(first.nonceHex, second.nonceHex);
  assert.notEqual(first.ciphertextHex, second.ciphertextHex);
});

test("V100.61 rejects decryption with a different encryption key", async () => {
  const envelope = await encryptIdentityPayload({
    identityPayload: privatePayload, encryptionKeyHex: key, keyVersion: 3,
  });
  await assert.rejects(() => decryptIdentityPayload({ envelope, encryptionKeyHex: wrongKey }));
});

test("V100.61 detects ciphertext tampering through the GCM authentication tag", async () => {
  const envelope = await encryptIdentityPayload({
    identityPayload: privatePayload, encryptionKeyHex: key, keyVersion: 3,
  });
  const last = envelope.ciphertextHex.at(-1);
  const tampered = {
    ...envelope,
    ciphertextHex: envelope.ciphertextHex.slice(0, -1) + (last === "0" ? "1" : "0"),
  };
  await assert.rejects(() => decryptIdentityPayload({ envelope: tampered, encryptionKeyHex: key }));
});

test("V100.61 rejects malformed keys, versions, and private identity payloads", async () => {
  const valid = { identityPayload: privatePayload, encryptionKeyHex: key, keyVersion: 1 };
  await assert.rejects(() => encryptIdentityPayload({ ...valid, encryptionKeyHex: "too-short" }));
  await assert.rejects(() => encryptIdentityPayload({ ...valid, keyVersion: 0 }));
  await assert.rejects(() => encryptIdentityPayload({
    ...valid, identityPayload: { applicantId: 123, beneficiaries: [] },
  }));
  await assert.rejects(() => encryptIdentityPayload({
    ...valid, identityPayload: { applicantId: null, beneficiaries: [{ index: -1, nationalId: "123" }] },
  }));
  await assert.rejects(() => encryptIdentityPayload({
    ...valid, identityPayload: { applicantId: null, beneficiaries: [
      { index: 0, nationalId: null }, { index: 0, nationalId: null },
    ] },
  }));
  await assert.rejects(() => encryptIdentityPayload({
    ...valid, identityPayload: { applicantId: null, beneficiaries: [], extra: "not allowed" },
  }));
});

test("V100.61 rejects unsupported, extended, or modified envelope metadata", async () => {
  const envelope = await encryptIdentityPayload({
    identityPayload: privatePayload, encryptionKeyHex: key, keyVersion: 3,
  });
  await assert.rejects(() => decryptIdentityPayload({
    envelope: { ...envelope, algorithm: "AES-CBC" }, encryptionKeyHex: key,
  }));
  await assert.rejects(() => decryptIdentityPayload({
    envelope: { ...envelope, keyVersion: 4 }, encryptionKeyHex: key,
  }));
  await assert.rejects(() => decryptIdentityPayload({
    envelope: { ...envelope, extra: "unexpected" }, encryptionKeyHex: key,
  }));
  await assert.rejects(() => decryptIdentityPayload({
    envelope: { ...envelope, nonceHex: "not-a-nonce" }, encryptionKeyHex: key,
  }));
});
