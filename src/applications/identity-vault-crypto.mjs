const ENVELOPE_FORMAT = "chapanakit-identity-vault";
const ENVELOPE_VERSION = 1;
const ALGORITHM = "AES-256-GCM";
const AAD_PREFIX = "chapanakit-identity-vault:v1:key:";

function fail(message) {
  throw new TypeError(message);
}

function validateKeyHex(value) {
  if (typeof value !== "string" || !/^[a-f0-9]{64}$/i.test(value)) {
    fail("Identity encryption key must be exactly 32 bytes encoded as 64 hexadecimal characters.");
  }
  return Uint8Array.from(value.match(/.{2}/g), (part) => Number.parseInt(part, 16));
}

function validateKeyVersion(value) {
  if (!Number.isSafeInteger(value) || value < 1) {
    fail("Identity encryption key version must be a positive safe integer.");
  }
  return value;
}

function validateIdentityPayload(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    fail("Private identity payload must be an object.");
  }
  if (Object.keys(payload).some((key) => !["applicantId", "beneficiaries"].includes(key))) {
    fail("Private identity payload contains an unsupported field.");
  }
  if (payload.applicantId !== null &&
      (typeof payload.applicantId !== "string" || !/^\\d{13}$/.test(payload.applicantId))) {
    fail("Applicant identity must be a normalized 13-digit string or null.");
  }
  if (!Array.isArray(payload.beneficiaries)) {
    fail("Beneficiary identity collection must be an array.");
  }
  for (const entry of payload.beneficiaries) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry) ||
        Object.keys(entry).some((key) => !["index", "nationalId"].includes(key)) ||
        !Number.isSafeInteger(entry.index) || entry.index < 0 ||
        (entry.nationalId !== null &&
          (typeof entry.nationalId !== "string" || !/^\\d{13}$/.test(entry.nationalId)))) {
      fail("Beneficiary identity entry must contain only an index and a normalized 13-digit ID or null.");
    }
  }
  return payload;
}

function toHex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function fromHex(value, expectedBytes, label) {
  if (typeof value !== "string" || !new RegExp("^[a-f0-9]{" + (expectedBytes * 2) + "}$", "i").test(value)) {
    fail(label + " must be " + expectedBytes + " bytes encoded as hexadecimal.");
  }
  return Uint8Array.from(value.match(/.{2}/g), (part) => Number.parseInt(part, 16));
}

function getCrypto(provider) {
  const selected = provider ?? globalThis.crypto;
  if (!selected?.subtle || typeof selected.getRandomValues !== "function") {
    fail("A Web Crypto implementation is required.");
  }
  return selected;
}

function additionalData(version) {
  return new TextEncoder().encode(AAD_PREFIX + version);
}

/**
 * Encrypts the private applicant/beneficiary identity payload.
 * The caller must persist the returned envelope inside a restricted private
 * vault using a real database transaction. This function never persists data.
 * The 256-bit key must be injected by a trusted server runtime and must never
 * be sent to a browser or stored in source control.
 */
export async function encryptIdentityPayload({
  identityPayload,
  encryptionKeyHex,
  keyVersion,
  cryptoProvider,
}) {
  const provider = getCrypto(cryptoProvider);
  const version = validateKeyVersion(keyVersion);
  const payload = validateIdentityPayload(identityPayload);
  const rawKey = validateKeyHex(encryptionKeyHex);
  const key = await provider.subtle.importKey("raw", rawKey, { name: "AES-GCM" }, false, ["encrypt"]);
  const nonce = provider.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const ciphertext = await provider.subtle.encrypt({
    name: "AES-GCM",
    iv: nonce,
    additionalData: additionalData(version),
    tagLength: 128,
  }, key, plaintext);

  return Object.freeze({
    format: ENVELOPE_FORMAT,
    formatVersion: ENVELOPE_VERSION,
    algorithm: ALGORITHM,
    keyVersion: version,
    nonceHex: toHex(nonce),
    ciphertextHex: toHex(new Uint8Array(ciphertext)),
  });
}

/**
 * Server-only verification/decryption helper for authorized vault workflows.
 * Do not expose this function through a public API or staff browser client.
 */
export async function decryptIdentityPayload({
  envelope,
  encryptionKeyHex,
  cryptoProvider,
}) {
  const provider = getCrypto(cryptoProvider);
  if (!envelope || typeof envelope !== "object" ||
      envelope.format !== ENVELOPE_FORMAT ||
      envelope.formatVersion !== ENVELOPE_VERSION ||
      envelope.algorithm !== ALGORITHM) {
    fail("Unsupported identity vault envelope.");
  }
  const version = validateKeyVersion(envelope.keyVersion);
  const rawKey = validateKeyHex(encryptionKeyHex);
  const nonce = fromHex(envelope.nonceHex, 12, "AES-GCM nonce");
  if (typeof envelope.ciphertextHex !== "string" ||
      !/^(?:[a-f0-9]{2})+$/i.test(envelope.ciphertextHex) ||
      envelope.ciphertextHex.length < 32) {
    fail("AES-GCM ciphertext is malformed.");
  }
  const ciphertext = Uint8Array.from(envelope.ciphertextHex.match(/.{2}/g), (part) => Number.parseInt(part, 16));
  const key = await provider.subtle.importKey("raw", rawKey, { name: "AES-GCM" }, false, ["decrypt"]);
  const plaintext = await provider.subtle.decrypt({
    name: "AES-GCM",
    iv: nonce,
    additionalData: additionalData(version),
    tagLength: 128,
  }, key, ciphertext);
  const decoded = JSON.parse(new TextDecoder().decode(plaintext));
  return validateIdentityPayload(decoded);
}

export const IDENTITY_VAULT_ENVELOPE = Object.freeze({
  format: ENVELOPE_FORMAT,
  formatVersion: ENVELOPE_VERSION,
  algorithm: ALGORITHM,
});
