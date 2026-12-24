import test from "node:test";
import assert from "node:assert/strict";
import { encryptApplicantNationalId } from "../supabase/functions/_shared/applicant-pii.mjs";

assert.ok(globalThis.crypto?.subtle, "Node runtime must expose Web Crypto");

const ID = "3700501101568";
const REQUEST_ID = "a3c2d1e0-1234-4234-8234-123456789abc";
const config = {
  activeVersion: "v1",
  encryptionKeyBase64: Buffer.alloc(32, 0x11).toString("base64"),
  hmacKeyBase64: Buffer.alloc(32, 0x22).toString("base64"),
};

async function decrypt(result, requestId = REQUEST_ID, cfg = config) {
  const key = await crypto.subtle.importKey(
    "raw", Buffer.from(cfg.encryptionKeyBase64, "base64"),
    { name: "AES-GCM" }, false, ["decrypt"],
  );
  const aad = new TextEncoder().encode(
    `chapanakit:applicant-id:v1:${result.keyVersion}:${requestId.toLowerCase()}`,
  );
  const plain = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: Buffer.from(result.nonceBase64, "base64"),
      additionalData: aad,
      tagLength: 128,
    },
    key,
    Buffer.from(result.ciphertextBase64, "base64"),
  );
  return new TextDecoder().decode(plain);
}

test("encrypts a valid Thai ID with AES-GCM and exposes only ciphertext, keyed lookup and last four", async () => {
  const result = await encryptApplicantNationalId(ID, REQUEST_ID, config);
  assert.deepEqual(Object.keys(result).sort(), [
    "ciphertextBase64", "keyVersion", "last4", "lookupHmacHex", "nonceBase64",
  ]);
  assert.equal(result.last4, "1568");
  assert.equal(result.keyVersion, "v1");
  assert.match(result.lookupHmacHex, /^[a-f0-9]{64}$/);
  assert.equal(await decrypt(result), ID);
  assert.ok(!JSON.stringify(result).includes(ID));
});

test("uses a fresh 96-bit nonce for every encryption but stable HMAC lookup for the same ID", async () => {
  const first = await encryptApplicantNationalId(ID, REQUEST_ID, config);
  const second = await encryptApplicantNationalId(ID, REQUEST_ID, config);
  assert.notEqual(first.nonceBase64, second.nonceBase64);
  assert.notEqual(first.ciphertextBase64, second.ciphertextBase64);
  assert.equal(first.lookupHmacHex, second.lookupHmacHex);
});

test("binds ciphertext to request ID through authenticated additional data", async () => {
  const result = await encryptApplicantNationalId(ID, REQUEST_ID, config);
  await assert.rejects(() => decrypt(result, "b3c2d1e0-1234-4234-8234-123456789abc"));
});

test("rejects tampered ciphertext", async () => {
  const result = await encryptApplicantNationalId(ID, REQUEST_ID, config);
  const bytes = Buffer.from(result.ciphertextBase64, "base64");
  bytes[0] ^= 1;
  await assert.rejects(() => decrypt({ ...result, ciphertextBase64: bytes.toString("base64") }));
});

test("rejects invalid Thai ID checksum and malformed identifiers", async () => {
  await assert.rejects(() => encryptApplicantNationalId("3700501101569", REQUEST_ID, config), /checksum/);
  await assert.rejects(() => encryptApplicantNationalId("123", REQUEST_ID, config), /13 digits/);
  await assert.rejects(() => encryptApplicantNationalId(ID, "not-a-uuid", config), /request ID/);
});

test("fails closed when either independent 256-bit key is missing or malformed", async () => {
  await assert.rejects(() => encryptApplicantNationalId(ID, REQUEST_ID, {
    ...config, encryptionKeyBase64: "",
  }), /encryption key/);
  await assert.rejects(() => encryptApplicantNationalId(ID, REQUEST_ID, {
    ...config, hmacKeyBase64: Buffer.alloc(16).toString("base64"),
  }), /exactly 32 bytes/);
  await assert.rejects(() => encryptApplicantNationalId(ID, REQUEST_ID, {
    ...config, activeVersion: "../v1",
  }), /key version/);
  await assert.rejects(() => encryptApplicantNationalId(ID, REQUEST_ID, {
    ...config, hmacKeyBase64: config.encryptionKeyBase64,
  }), /must be independent/);
});
